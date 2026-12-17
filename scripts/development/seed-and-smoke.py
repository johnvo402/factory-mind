"""Seed the local Development stack through its real HTTP API, then verify it."""

import argparse
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path


class Api:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip("/")
        self.token = None
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def raw(self, method, path, body=None, content_type=None, expected=200):
        headers = {"Accept": "*/*"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        if content_type:
            headers["Content-Type"] = content_type
        request = urllib.request.Request(
            self.base_url + path, body, headers, method=method
        )
        try:
            response = self.opener.open(request, timeout=150)
        except urllib.error.HTTPError as error:
            if error.code != expected:
                raise RuntimeError(f"{method} {path}: HTTP {error.code}") from None
            response = error
        with response:
            if response.code != expected:
                raise RuntimeError(f"{method} {path}: unexpected status")
            return response.read()

    def call(self, method, path, payload=None, expected=200):
        body = json.dumps(payload).encode("utf-8") if payload is not None else None
        data = json.loads(self.raw(method, path, body, "application/json" if body is not None else None, expected))
        return data.get("data", data)

    def login(self, email, password):
        session = self.call(
            "POST", "/api/auth/login", {"email": email, "password": password}
        )
        self.token = session["accessToken"]

    def ensure(self, route, key, value, payload):
        data = self.call("GET", route)
        items = data.get("items", []) if isinstance(data, dict) else data
        existing = next((item for item in items if item[key] == value), None)
        return existing or self.call("POST", route, payload)


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4200")
    parser.add_argument("--env-file", type=Path, default=Path(".env.local"))
    parser.add_argument("--report", type=Path, default=Path(".var/local-smoke.json"))
    parser.add_argument("--live-ai", action="store_true", help="Also call the configured Gemini provider for PDF/RAG/chat/action checks.")
    args = parser.parse_args()
    settings = dict(
        line.split("=", 1)
        for line in args.env_file.read_text(encoding="utf-8-sig").splitlines()
        if line.strip() and not line.lstrip().startswith("#") and "=" in line
    )
    environment = settings.get("ASPNETCORE_ENVIRONMENT", "").strip().strip("\"'")
    check(environment == "Development", "This seed script requires a Development env file.")
    api = Api(args.base_url)
    password = os.environ.get("FACTORYMIND_SEED_PASSWORD", "Demo@123")
    api.login(os.environ.get("FACTORYMIND_SEED_EMAIL", "admin@factorymind.local"), password)
    refreshed = api.call("POST", "/api/auth/refresh", {})
    api.token = refreshed["accessToken"]
    passed = ["admin login and refresh-token rotation"]

    def entity(route, code, name, **extra):
        return api.ensure(route, "code", code, {"code": code, "name": name, **extra})

    centers = [
        entity("/api/work-centers", "DEMO-CUT", "Demo Cutting", description="Local demo"),
        entity("/api/work-centers", "DEMO-ASSEMBLY", "Demo Assembly", description="Local demo"),
    ]
    for center in centers:
        route = f"/api/work-centers/{center['id']}/calendar"
        calendar = api.call("GET", route)
        if not calendar["shifts"]:
            api.call("PUT", route, {
                "parallelCapacity": 2,
                "shifts": [
                    {"dayOfWeek": day, "startTime": "08:00:00", "endTime": "17:00:00"}
                    for day in range(7)
                ],
                "daysOff": [],
            })
    machines = [
        entity("/api/machines", f"DEMO-M-{index + 1}", f"Demo Machine {index + 1}",
               status="available", workCenterId=center["id"])
        for index, center in enumerate(centers)
    ]
    materials = [
        entity("/api/materials", "DEMO-STEEL", "Demo Steel", unit="kg"),
        entity("/api/materials", "DEMO-BOX", "Demo Carton", unit="piece"),
    ]
    product = entity("/api/products", "DEMO-KIT", "Demo Assembly Kit")
    warehouses = [
        entity("/api/warehouses", "DEMO-RAW-A", "Demo Raw A", description="Local demo"),
        entity("/api/warehouses", "DEMO-RAW-B", "Demo Raw B", description="Local demo"),
        entity("/api/warehouses", "DEMO-FG", "Demo Finished Goods", description="Local demo"),
    ]
    for material in materials:
        for warehouse in warehouses[:2]:
            balances = api.call("GET", f"/api/inventories?materialId={material['id']}&warehouseId={warehouse['id']}")
            if not balances:
                api.call("POST", "/api/inventories/receive", {
                    "materialId": material["id"], "warehouseId": warehouse["id"],
                    "quantity": 1000, "note": "Opening local demo stock",
                    "referenceType": "LocalDemo", "referenceId": None,
                })
    passed.append("master data, work-center calendars, raw inventory receipts")

    product_route = f"/api/products/{product['id']}"
    if not any(bom["status"] == "active" for bom in api.call("GET", product_route + "/boms")):
        bom = api.call("POST", product_route + "/boms", {
            "outputQuantity": 1,
            "items": [
                {"materialId": material["id"], "quantity": quantity, "scrapPercentage": 0}
                for material, quantity in zip(materials, [2, 1])
            ],
        })
        api.call("POST", product_route + f"/boms/{bom['id']}/activate", {})
    if not any(route["status"] == "active" for route in api.call("GET", product_route + "/routings")):
        routing = api.call("POST", product_route + "/routings", {
            "operations": [
                {"sequence": index + 1, "name": name, "workCenterId": center["id"],
                 "setupTimeMinutes": 5, "runTimeMinutes": 20, "description": "Local demo"}
                for index, (center, name) in enumerate(zip(centers, ["Cut", "Assemble"]))
            ],
        })
        api.call("POST", product_route + f"/routings/{routing['id']}/activate", {})
    check(api.call("GET", product_route + "/material-requirements?quantity=10")["canProduce"],
          "Seeded material stock is insufficient.")
    passed.append("active BOM, active routing, material requirements")

    def create_order(number, days, priority="normal"):
        data = api.call("GET", "/api/production-orders?search=" + urllib.parse.quote(number) + "&pageSize=100")
        existing = next((item for item in data["items"] if item["number"] == number), None)
        if existing:
            return existing
        return api.call("POST", "/api/production-orders", {
            "number": number, "productId": product["id"], "quantity": 10,
            "dueDate": (datetime.now(timezone.utc) + timedelta(days=days)).isoformat(),
            "priority": priority,
        })

    def release(item):
        if item["status"] == "planned":
            return api.call("POST", f"/api/production-orders/{item['id']}/release", {})
        return item

    def start(item):
        item = release(item)
        if item["status"] == "released":
            route = f"/api/production-orders/{item['id']}"
            requirements = api.call("GET", route + "/material-requirements")
            allocations = [
                {"materialId": material["materialId"], "warehouseId": warehouse["id"],
                 "quantity": material["requiredQuantity"] / 2}
                for material in requirements["materials"] for warehouse in warehouses[:2]
            ]
            return api.call("POST", route + "/start", {"allocations": allocations})
        return item

    completed = start(create_order("PO-DEMO-COMPLETE", 1))
    route = f"/api/production-orders/{completed['id']}"
    if completed["status"] == "in_progress":
        for operation, machine in zip(api.call("GET", route + "/operations"), machines):
            operation_route = route + f"/operations/{operation['id']}"
            if operation["status"] == "pending":
                api.call("POST", operation_route + "/start", {"machineId": machine["id"]})
            if operation["status"] != "completed":
                api.call("POST", operation_route + "/complete", {})
        completed = api.call("POST", route + "/complete", {"warehouseId": warehouses[2]["id"]})
    check(completed["status"] == "completed", "Production completion did not succeed.")
    outputs = api.call("GET", f"/api/product-inventories/transactions?productId={product['id']}&pageSize=100")["items"]
    order_outputs = [item for item in outputs if item["referenceId"] == completed["id"]]
    check(len(order_outputs) == 1 and order_outputs[0]["quantity"] == completed["quantity"],
          "Completed order must have exactly one finished-goods receipt.")
    passed.append("release, split-warehouse consumption, sequential machine execution, finished-goods output")

    release(create_order("PO-DEMO-RELEASED", 2, "high"))
    running = start(create_order("PO-DEMO-RUNNING", 1, "urgent"))
    running_route = f"/api/production-orders/{running['id']}"
    operations = api.call("GET", running_route + "/operations")
    if operations and operations[0]["status"] == "pending":
        api.call("POST", running_route + f"/operations/{operations[0]['id']}/start",
                 {"machineId": machines[0]["id"]})
    create_order("PO-DEMO-PLANNED", 5)
    create_order("PO-DEMO-OVERDUE", -1, "urgent")
    cancelled = create_order("PO-DEMO-CANCELLED", 3)
    if cancelled["status"] in ("planned", "released"):
        api.call("POST", f"/api/production-orders/{cancelled['id']}/cancel", {})

    counts = {}
    for route in ["/api/dashboard/summary", "/api/production-orders/planning",
                  "/api/production-orders/schedule-preview?horizonDays=14",
                  "/api/inventories/transactions", "/api/product-inventories",
                  "/api/product-inventories/transactions", "/api/settings/company",
                  "/api/settings/users", "/api/settings/ai", "/api/documents",
                  "/api/conversations"]:
        data = api.call("GET", route)
        counts[route] = len(data) if isinstance(data, list) else "OK"
    passed.append("dashboard, delivery planning, schedule preview, ledgers, settings, documents, conversations")
    for role, email in [("Manager", "manager@factorymind.local"), ("User", "operator@factorymind.local")]:
        client = Api(args.base_url)
        client.login(email, "Demo@123")
        client.call("GET", "/api/dashboard/summary")
        client.call("GET", "/api/settings/company", expected=403)
        if role == "User":
            client.call("GET", "/api/machines", expected=403)
        else:
            client.call("GET", "/api/machines")
        client.call("POST", "/api/auth/logout", {})
    passed.append("Manager/User role permissions and logout")

    from live_features import verify_excel, verify_live_ai
    passed.extend(verify_excel(api))
    if args.live_ai:
        passed.extend(verify_live_ai(api, product["id"]))

    report = {"generatedAt": datetime.now(timezone.utc).isoformat(), "baseUrl": args.base_url,
              "status": "passed", "checks": passed, "reads": counts}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Seed/smoke failed: {error}", file=sys.stderr)
        sys.exit(1)
