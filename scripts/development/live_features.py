"""Live Excel and optional Gemini checks for the local seed/smoke command."""

import io
import json
import time
import uuid
import xml.etree.ElementTree as ET
import zipfile

XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def upload(api, path, fields, filename, content, content_type):
    boundary = "factorymind-" + uuid.uuid4().hex
    parts = []
    for name, value in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
    parts.extend([
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: {content_type}\r\n\r\n'.encode(),
        content,
        f"\r\n--{boundary}--\r\n".encode(),
    ])
    response = api.raw("POST", path, b"".join(parts), "multipart/form-data; boundary=" + boundary)
    data = json.loads(response)
    return data.get("data", data)


def fill_template(content, values):
    with zipfile.ZipFile(io.BytesIO(content)) as source:
        shared = []
        if "xl/sharedStrings.xml" in source.namelist():
            shared = ["".join(item.itertext()) for item in ET.fromstring(source.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(source.read("xl/worksheets/sheet1.xml"))
        data = sheet.find("s:sheetData", NS)
        headers = []
        for cell in data[0]:
            value = cell.find("s:v", NS)
            headers.append(shared[int(value.text)] if cell.get("t") == "s" else "".join(cell.find("s:is", NS).itertext()))
        for existing in list(data)[1:]:
            data.remove(existing)
        row = ET.SubElement(data, "{" + NS["s"] + "}row", r="2")
        for index, header in enumerate(headers):
            cell = ET.SubElement(row, "{" + NS["s"] + "}c", r=f"{chr(65 + index)}2", t="inlineStr")
            inline = ET.SubElement(cell, "{" + NS["s"] + "}is")
            ET.SubElement(inline, "{" + NS["s"] + "}t").text = str(values[header])
        dimension = sheet.find("s:dimension", NS)
        if dimension is not None:
            dimension.set("ref", f"A1:{chr(64 + len(headers))}2")
        result = io.BytesIO()
        with zipfile.ZipFile(result, "w", zipfile.ZIP_DEFLATED) as target:
            for item in source.infolist():
                target.writestr(item, ET.tostring(sheet, encoding="utf-8", xml_declaration=True)
                                if item.filename == "xl/worksheets/sheet1.xml" else source.read(item.filename))
    return result.getvalue()


def verify_excel(api):
    prefix = "DEMO-XLS"
    cases = {
        "machine": {"code": prefix + "-M", "name": "Excel Demo Machine", "status": "available"},
        "material": {"code": prefix + "-MAT", "name": "Excel Demo Material", "unit": "kg"},
        "product": {"code": prefix + "-P", "name": "Excel Demo Product"},
        "inventory": {"materialCode": prefix + "-MAT", "warehouseCode": "DEMO-RAW-A", "quantity": 100},
        "production_order": {"number": "PO-" + prefix, "productCode": prefix + "-P", "quantity": 5},
    }
    results = []
    for entity_type, values in cases.items():
        if entity_type == "production_order":
            existing = any(item["number"] == values["number"] for item in api.call(
                "GET", "/api/production-orders?search=" + values["number"])["items"])
        elif entity_type == "inventory":
            existing = any(item["materialCode"] == values["materialCode"]
                           and item["warehouseCode"] == values["warehouseCode"]
                           for item in api.call("GET", "/api/inventories"))
        else:
            route = {"machine": "machines", "material": "materials", "product": "products"}[entity_type]
            existing = any(item["code"] == values["code"] for item in api.call("GET", "/api/" + route))
        template = api.raw("GET", "/api/imports/excel/template/" + entity_type)
        workbook = fill_template(template, values)
        preview = upload(api, "/api/imports/excel/preview", {"entityType": entity_type}, "demo.xlsx", workbook, XLSX_TYPE)
        if preview["totalRows"] != 1 or len(preview["suggestedMapping"]) != len(values):
            raise RuntimeError(f"Excel preview failed for {entity_type}")
        result = upload(api, "/api/imports/excel/import", {
            "entityType": entity_type, "mapping": json.dumps(preview["suggestedMapping"])
        }, "demo.xlsx", workbook, XLSX_TYPE)
        if existing:
            if result["importedCount"] != 0 or not result["errors"] or any(
                "already exists" not in error["message"] for error in result["errors"]
            ):
                raise RuntimeError(f"Excel duplicate protection failed for {entity_type}")
        elif result["importedCount"] != 1 or result["errors"]:
            raise RuntimeError(f"Excel import failed for {entity_type}")
        results.append(f"Excel {entity_type}: template, preview, import")
    return results


def chat(api, conversation_id, question):
    content = api.raw("POST", f"/api/conversations/{conversation_id}/messages/stream",
                      json.dumps({"content": question}).encode(), "application/json").decode("utf-8")
    events = []
    for frame in content.replace("\r\n", "\n").split("\n\n"):
        lines = frame.splitlines()
        kind = next((line[6:] for line in lines if line.startswith("event:")), "message").strip()
        data = "\n".join(line[5:].lstrip() for line in lines if line.startswith("data:"))
        if data:
            events.append((kind, json.loads(data)))
    if not any(kind == "done" for kind, _ in events) or any(kind == "error" for kind, _ in events):
        raise RuntimeError("Live Gemini SSE did not complete successfully.")
    if not any(kind == "token" and data.get("content") for kind, data in events):
        raise RuntimeError("Live Gemini SSE produced no answer.")
    return events


def demo_sop_pdf():
    lines = [
        "FactoryMind Local Demo SOP",
        "Before maintenance: stop the machine and isolate electrical power.",
        "Before production: verify the BOM and explicit warehouse allocations.",
        "Execute Cut before Assemble. Complete every required operation.",
        "Receive completed kits into the finished goods warehouse.",
    ]
    stream = ("BT /F1 12 Tf 50 750 Td " + " 0 -24 Td ".join(
        "(" + line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ") Tj"
        for line in lines
    ) + " ET").encode("ascii")
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
               b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
               f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream"]
    result = bytearray(b"%PDF-1.4\n")
    offsets = []
    for index, content in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(f"{index} 0 obj\n".encode() + content + b"\nendobj\n")
    xref = len(result)
    result.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(result)


def verify_live_ai(api, product_id):
    title = "FactoryMind Local Demo SOP"
    document = next((item for item in api.call("GET", "/api/documents") if item["title"] == title), None)
    if document is None:
        document = upload(api, "/api/documents", {"title": title}, "factorymind-demo-sop.pdf", demo_sop_pdf(), "application/pdf")
    deadline = time.monotonic() + 150
    while document["status"] not in ("ready", "failed") and time.monotonic() < deadline:
        time.sleep(3)
        document = next(item for item in api.call("GET", "/api/documents") if item["id"] == document["id"])
    if document["status"] != "ready":
        raise RuntimeError("PDF processing/embedding is not ready: " + document["status"])
    matches = api.call("POST", "/api/knowledge/search", {"query": "FactoryMind Demo SOP maintenance isolate power", "limit": 5})
    if not any(item["documentId"] == document["id"] for item in matches):
        raise RuntimeError("Live knowledge retrieval did not return the uploaded PDF.")
    conversation = api.call("POST", "/api/conversations", {"title": "Local Docker live AI smoke"})
    chat(api, conversation["id"], "Tóm tắt SOP FactoryMind Local Demo SOP và trích dẫn nguồn.")
    messages = api.call("GET", f"/api/conversations/{conversation['id']}/messages")
    if not any(item.get("citations") for item in messages):
        raise RuntimeError("Knowledge chat did not persist a document citation.")
    results = ["PDF upload, background parsing, live Gemini embeddings, knowledge search, cited SSE chat"]

    business_events = chat(api, conversation["id"], "Trạng thái lệnh PO-DEMO-COMPLETE là gì? Trích dẫn dữ liệu nghiệp vụ.")
    if not any(kind == "business-evidence" and data.get("businessEvidence") for kind, data in business_events):
        raise RuntimeError("Live business chat did not return cited manufacturing evidence.")
    results.append("live manufacturing business-evidence SSE chat")

    number = "PO-DEMO-AI-" + uuid.uuid4().hex[:6].upper()
    order = api.call("POST", "/api/production-orders", {
        "number": number,
        "productId": product_id, "quantity": 2, "priority": "normal",
    })
    events = chat(api, conversation["id"], "Release " + order["number"])
    proposals = [data for kind, data in events if kind == "ai-action-proposal"]
    if len(proposals) != 1 or proposals[0]["status"] != "pending":
        raise RuntimeError("Live action planner did not produce exactly one pending release proposal.")
    proposal_id = proposals[0]["proposalId"]
    confirmed = api.call("POST", f"/api/ai/actions/{proposal_id}/confirm", {})
    if confirmed["status"] != "succeeded":
        raise RuntimeError("Explicit confirmation did not release the demo order.")
    current = api.call("GET", "/api/production-orders?search=" + number)["items"]
    if len(current) != 1 or current[0]["status"] != "released":
        raise RuntimeError("AI confirmation must release the exact order without starting it.")
    retried = api.call("POST", f"/api/ai/actions/{proposal_id}/confirm", {})
    if retried["status"] != "succeeded":
        raise RuntimeError("Confirmation retry was not idempotent.")
    results.append("live AI release proposal, explicit confirmation, idempotent confirmation retry")
    return results
