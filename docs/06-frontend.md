# 📄 06 - Frontend Design

Đây **không phải** là tài liệu về CSS hay Tailwind.

Đây là tài liệu trả lời:

> Người dùng sẽ sử dụng FactoryMind như thế nào?

---

# 1. Design Principles

Chỉ có 5 nguyên tắc.

### 1. AI First

Chat luôn là trung tâm.

---

### 2. Simple

Không quá 2 lần click để đến bất kỳ chức năng nào.

---

### 3. Read First

80% thời gian người dùng chỉ xem.

20% mới chỉnh sửa.

---

### 4. Adaptive

Desktop và laptop là trải nghiệm chính. Mobile vẫn phải điều hướng được, đọc được và thao tác được với các luồng cốt lõi.

---

### 5. Fast

Không có loading dài.

Streaming khi AI trả lời.

---

# 2. Navigation

Chỉ có 6 menu.

```text
🏠 Dashboard

💬 Chat

📚 Knowledge

📦 Data

⚙ Settings

👤 Profile
```

Không có Inventory.

Không có Machine.

Không có Material.

Những thứ đó nằm trong Data.

---

# 3. Screens

MVP chỉ có **8 màn hình**.

## Login

Login dùng một form rõ ràng, không điền sẵn mật khẩu ngoài môi trường Development. Input có label, trạng thái focus, validation và nút hiện/ẩn mật khẩu.

---

## Dashboard

Hiển thị:

```text
Orders

Inventory

Machine

Knowledge

Recent Chat
```

---

## Chat ⭐

Đây là màn hình quan trọng nhất.

```
------------------------------------

FactoryMind

------------------------------------

Hỏi bất cứ điều gì...

________________________

------------------------------------

Chat History

------------------------------------

AI Response

------------------------------------
```

Chat chiếm khoảng 70% diện tích màn hình.

The implemented chat workspace keeps transport, state, and rendering separate. `ChatApiService` owns REST and authenticated POST streaming, `ChatStore` owns conversations and optimistic stream state, and standalone components render the sidebar, messages, Markdown, and citation evidence. Native `fetch` is used for the SSE response because the endpoint requires a JSON POST body and bearer token; one retry is allowed after refreshing an expired access token.

Assistant Markdown is compiled with `marked` and bound as an untrusted string through Angular `[innerHTML]`, allowing Angular's HTML sanitizer to remain active. The frontend never calls a `bypassSecurityTrust...` API for model output.

---

## Knowledge

```
Upload

↓

Documents

↓

Search
```

---

## Data

Tabs:

```text
Machine

Material

Inventory

Product

Production Order
```

Mỗi tab chỉ có:

* Danh sách
* Thêm
* Sửa
* Xóa

---

## Settings

```text
Company

AI

Users
```

---

## Profile

Thông tin cá nhân.

---

## Not Found

404.

Done.

---

# 4. Component

Chỉ định nghĩa những component sẽ tái sử dụng.

Ví dụ:

```text
Button

Input

Table

Dialog

Toast

Chat Bubble

Markdown Viewer

Citation Card
```

---

# 5. Layout

```
+--------------------------------------+

Sidebar

-------------------

Dashboard

Chat

Knowledge

Data

Settings

-------------------

Main Content

+--------------------------------------+
```

Sidebar cố định trên desktop. Ở màn hình nhỏ, sidebar trở thành top bar và navigation chính chuyển xuống bottom navigation tối đa 4 mục. Không được ẩn đường dẫn tới một workspace mà không cung cấp cách điều hướng thay thế.

Mỗi workspace có URL riêng để reload, deep link và browser Back hoạt động:

```text
/chat
/knowledge
/data/machines
/data/materials
/data/inventories
/data/products
/data/production-orders
/data/product-inventories
/settings
```

Nội dung desktop dùng container nhất quán; Chat giới hạn chiều rộng đọc, các màn hình dữ liệu tận dụng chiều rộng còn lại cho table.

---

# 5.1 Visual System

FactoryMind dùng hướng **Industrial AI Cockpit**: tối giản, tin cậy, ưu tiên khả năng đọc và dữ liệu vận hành.

* Màu nền, surface, text, border và trạng thái phải đi qua semantic CSS variables.
* Emerald là màu thương hiệu và primary action; blue chỉ dùng cho AI evidence/citation.
* Spacing theo nhịp 4/8px; radius chỉ dùng các mức 8/12/16px.
* Body 16px, table/compact UI 14px, metadata không nhỏ hơn 12px.
* Icon là SVG từ một visual language thống nhất, không dùng emoji hoặc ký tự font làm structural icon.
* Control tương tác cao tối thiểu 40px trên desktop và 44px trên mobile.
* Mọi control có `:focus-visible`; motion tôn trọng `prefers-reduced-motion`.
* Dialog/sheet phải trap focus, đóng bằng Escape và trả focus về trigger.

---

# 6. AI Response

Response luôn theo format.

```
Answer

-------------------

Evidence

-------------------

Source
```

Ví dụ:

```
Kho hiện còn 1.200 kg PP.

-------------------

Tồn kho thực tế: 1.200 kg

Đã đặt trước: 300 kg

Khả dụng: 900 kg

-------------------

Nguồn:

Inventory
```

---

# 7. Empty State

Đây là phần nhiều dự án quên.

Ví dụ.

Knowledge.

```
Chưa có tài liệu.

↓

Upload tài liệu đầu tiên.
```

---

Chat.

```
Bạn muốn hỏi điều gì?
```

---

Data.

```
Chưa có dữ liệu.

↓

Import Excel.
```

---

# 8. Error State

Ví dụ.

```
AI không thể trả lời.

↓

Thử lại.
```

Hoặc.

```
Không tìm thấy dữ liệu.
```

---

# 9. Responsive

MVP ưu tiên Desktop/Laptop nhưng hỗ trợ đầy đủ navigation và luồng đọc/ghi cơ bản trên Tablet/Mobile.

Các breakpoint kiểm thử bắt buộc:

* 375px: điện thoại nhỏ.
* 768px: tablet.
* 1024px: laptop nhỏ.
* 1440px: desktop.

Table có thể cuộn ngang trong vùng riêng; page không được tạo horizontal scroll. Fixed composer và bottom navigation phải chừa đúng content inset.

---

# 🎨 Tech Stack

* Angular 20

* Signals

* RxJS

* Angular Router

* SCSS + semantic CSS variables

Đây là toàn bộ stack.

---

# Authentication session

The access token and user profile live only in an Angular in-memory auth store. The refresh token is an `HttpOnly` cookie and is never read by JavaScript. Application bootstrap restores the session through `POST /api/auth/refresh`; the HTTP interceptor performs one shared refresh on 401 and retries the failed request once.

Development uses the Angular `/api` proxy. Production should serve the frontend and API from the same site.

---

# 🚨 Một thay đổi rất lớn

Lúc đầu mình định có menu **Dashboard**.

Sau khi suy nghĩ lại...

## Mình muốn bỏ Dashboard làm trang chủ.

Trang chủ sẽ là **Chat**.

Giống ChatGPT.

Khi người dùng mở FactoryMind:

```
Xin chào 👋

Hôm nay bạn muốn biết điều gì?

____________________________
```

Bên dưới là:

* 4 KPI nhỏ (Orders, Inventory, Machines, Alerts).
* Các cuộc trò chuyện gần đây.

The implemented chat home loads these KPI values from the tenant-scoped dashboard summary endpoint. KPI failure is isolated from chat: the user can still start a conversation and retry the dashboard without reloading the workspace.

The Data workspace includes an Excel import wizard only for Machine, Material, Product, raw Inventory opening balances, and Production Order. Work Centers and Finished Goods hide the import action entirely and can never fall back to Machine import. The wizard can download an authenticated `.xlsx` template before file selection; its first `Data` sheet uses exact backend field names and its `Hướng dẫn` sheet explains every field with Vietnamese examples. Custom workbooks still use preview, suggested/manual mapping, confirmation, and row-level validation without partial import.

The Inventory workspace is a warehouse ledger view rather than balance CRUD. It lists current material/warehouse quantities and last update time, provides Receive, Issue, Adjust, and Transfer forms, manages active/deactivated warehouses, and opens a paged transaction history. Positive and negative changes use both a sign and accessible color treatment. Forms keep visible labels, inline validation, focus indicators, and disabled/loading feedback consistent with the existing workspace styling.

The Production Order workspace treats status as a business state instead of an editable field. Planned rows expose material preview, edit, Release, and Cancel; Released rows expose the locked BOM revision, material preview, explicit multi-warehouse allocation, Start, and Cancel; InProgress rows show execution timestamps and remain frozen. Allocation inputs keep per-Material totals visible, use inline validation, and enable Start only when every server-calculated requirement is matched. Server validation remains authoritative.

Production execution uses dedicated dialog state for material preview, Release confirmation, Start
allocation, Cancel confirmation, operation execution, and final completion. Opening execution always
reloads `/api/production-orders/{id}/operations` and Machines instead of trusting the list snapshot.
Starting an operation still requires an explicitly selected Available Machine in the required Work
Center. Completing an operation refreshes orders, operations, and Machines; completing the order is a
separate confirmed action that requires a destination Warehouse.

Lifecycle mutations and their follow-up reads have separate outcomes. Once Release, Start, Cancel,
Complete, Start Operation, or Complete Operation succeeds, a failed refresh is shown as a non-fatal
warning asking the user to reload; it never changes the confirmed mutation into a failure or retries
the mutation.

The Start dialog loads the latest locked-BOM requirements and active Warehouses. Each Material can be
split across multiple Warehouse rows; every row requires a Warehouse and positive quantity, and the
rounded six-decimal total must equal the server-calculated requirement. The dialog uses a second,
high-impact confirmation before the POST. Failed API validation stays inside the dialog and preserves
the allocation draft.

Raw and finished inventory remain separate by design:

| Workspace | Domain records | UI mutations |
| --- | --- | --- |
| Kho vật tư | `Material`, `InventoryBalance`, `InventoryTransaction` | Receive, Issue, Adjust, Transfer |
| Kho thành phẩm | `Product`, `ProductInventoryBalance`, `ProductInventoryTransaction` | None; read-only balances and filtered/paged history |

`ProductionOutput` appears only after the backend completes a Production Order. The frontend never
calls inventory issue endpoints for production consumption and never creates finished-goods records.
Finished-goods history renders `referenceType`, a non-null `referenceId`, and the note so the output
can be traced back to its manufacturing source.
Manual Release uses a Production Order confirmation dialog; AI Release remains
`proposal -> explicit human confirmation -> canonical Release command`. No other AI write action is
exposed.

Knowledge is a first-class workspace for PDF upload, asynchronous processing status, retry after parsing failure, and semantic-search inspection with document, page, excerpt, and score. While documents are uploaded or processing, the list polls quietly without blocking the rest of the UI.

Document list rows expose **Xem file** regardless of processing status. Search results and expanded
Chat citations open the same document viewer at their referenced page. The viewer downloads the
original PDF through authenticated HttpClient and renders its pages with lazy-loaded PDF.js in a
responsive dialog. Page navigation, zoom, loading/error/retry, close/focus restoration and original
file download are available. PDF.js worker/font/CMap/WASM assets come from the same pinned package
and are served locally. Loading/render tasks are cancelled and download Blob URLs are revoked when
the viewer changes or closes; access tokens and MinIO paths never appear in viewer URLs.

Settings has Company, Users, and AI tabs. Admins can rename the company and manage tenant users. The AI tab shows the active Gemini models, key readiness, and a re-index action; it never accepts, stores, or renders provider credentials in browser state.

Lý do:

* Người dùng mở ứng dụng vì muốn hỏi AI.
* Dashboard chỉ đóng vai trò cung cấp ngữ cảnh nhanh.
* Toàn bộ trải nghiệm xoay quanh cuộc hội thoại.

Điều này cũng giúp sản phẩm khác biệt với ERP truyền thống, vốn luôn bắt đầu bằng một dashboard đầy biểu đồ.

## Step 12A planning UX

Production Orders có form `Hạn giao` và `Mức ưu tiên`, bộ lọc Status/Priority/Delivery Status, sort và
pagination dùng Angular Signals. Date input là ngày kinh doanh và được gửi ở cuối ngày UTC. Table
hiển thị ngày Việt Nam, “Chưa đặt” cho null, và badge có icon + text cho urgency/risk; frontend chỉ
format `deliveryStatus`/`daysUntilDue` từ backend, không tự tính overdue.

Khối “Rủi ro giao hàng” cung cấp shortcut Quá hạn, Sắp đến hạn và Khẩn cấp rồi tải endpoint planning
đã sort/paginate phía server. Dashboard thêm năm KPI planning. Nội dung UI nói rõ đây là phân loại hạn
giao, không phải ETA hay phân tích năng lực; layout table cuộn ngang trong card ở màn hình hẹp.

## Step 12B planning UX

Settings thêm label `Múi giờ vận hành` và không suy đoán timezone trình duyệt. Work Center action
`Lịch & năng lực` mở dialog keyboard-accessible để sửa capacity, nhiều ca/ngày và ngày nghỉ; client
báo overlap/duplicate trước khi backend revalidate.

Route Manager `/planning` là lazy standalone workspace. Nó có horizon 7/14/30, explicit refresh và
GeneratedAt/timezone; summary cards, bảng capacity, projected-completion table và warnings đều dùng
server facts. Gantt HTML/CSS chỉ đọc, cuộn ngang, label sticky, bar focusable và panel detail. Màu luôn
kèm text/marker cho provisional và projected-late; bảng PO là accessible exact-value fallback. Không
có drag/drop, resize, future Machine assignment hoặc save schedule.

Horizon đang chọn và horizon của preview đang hiển thị là hai trạng thái khác nhau. Khi request mới
thất bại, UI giữ preview cũ, hiển thị rõ số ngày đã tải và lấy day headers, Gantt width/geometry cùng
warning text từ `horizonStart`/`horizonEnd` của response cũ; lỗi có `role="alert"`. Vì vậy chọn 30 ngày
không thể relabel preview 14 ngày còn trên màn hình.

---
