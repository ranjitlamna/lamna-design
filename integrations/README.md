# Integration recipes

These recipes turn Lamna Design into the **manufacturing brain** sitting in front of whatever CRM, ERP, or messaging platform you already pay for. Each recipe is built around the public REST surface (`/api/v1/...`) and the audit-log webhook, so they work without any LamnaPlus involvement.

All recipes use **free or self-hostable tools**:

- [n8n](https://n8n.io/) — self-host, MIT-equivalent licence, runs on a $5 droplet.
- [Zapier free tier](https://zapier.com/pricing) — 100 tasks/month for very low-volume shops.
- Native Slack / WhatsApp Cloud API webhooks where applicable.

> All recipes assume a JWT for a service account with the `admin` role minted from LamnaPlus. Pass it as the `Authorization: Bearer …` header.

---

## 1. New design → CRM lead

When a salesperson hits "New Design" in the Projects page, push a lead into HubSpot / Zoho / a Google Sheet so the sales team has visibility before the design is even saved.

### n8n flow

1. **Schedule trigger** every 60s (or webhook from `audit.log` shipping if you're forwarding).
2. **HTTP Request** node:
   - Method `GET`
   - URL `https://design.example.com/api/v1/admin/audit?action=design.create`
   - Auth header with the service JWT
3. **Function** node: filter to entries newer than `$workflow.lastRunAt`.
4. **HubSpot → Create Contact** (or **Google Sheets → Append Row**) using `meta.designName`, `meta.projectName`, `actorId`.

### Zapier alternative

- Trigger: **Schedule by Zapier** every 5 min
- Action: **Webhooks by Zapier → GET** the same audit URL, then `Filter` on `action == design.create`
- Action: **HubSpot → Create or Update Contact**

---

## 2. Render finished → Slack notification with thumbnail

n8n flow:

1. **Schedule** every 30s
2. **HTTP Request**: `GET /api/v1/render?status=done` (or fetch all + filter)
3. **Function**: deduplicate against a small KV store keyed by `id`
4. **Slack → Post message** to `#renders`:
   ```
   :art: Render ready for *{{ designName }}*
   <{{ outputUrl }}|Open render>
   ```
5. Optionally **HTTP Download** the render and **Slack → Upload File** for an inline preview.

---

## 3. Work-order state change → ERP work-order

When the shop floor flips a work order to `cutting`, push it into your ERP so production accounting kicks in.

### n8n flow

1. **Webhook** node listening at `/lamna-wo`
2. Configure Lamna Design's audit forwarder (see *Setup → Audit webhook* below) to POST `work_order.transition` events to that webhook.
3. **Switch** node on `meta.toState`:
   - `cutting` → **HTTP Request** to your ERP's `/work_orders` endpoint
   - `shipped` → **HTTP Request** to your ERP's `/invoices/draft` endpoint
4. **HTTP Request**: `GET /api/v1/cutlists/{designId}` to enrich the payload with the BOM if your ERP wants it.

### Sample ERP payload

```json
{
  "external_id": "{{ subjectId }}",
  "design_id": "{{ meta.designId }}",
  "state": "{{ meta.toState }}",
  "started_at": "{{ createdAt }}",
  "operator_id": "{{ actorId }}"
}
```

---

## 4. Cutlist → vendor email PDF

Salespeople love sending a one-click PDF to vendors. Wire the cutlist export endpoint into n8n:

1. **Webhook** node, e.g. `/email-cutlist?designId=…`
2. **HTTP Request**:
   - `GET /api/v1/designs/{{ designId }}/cutlist.pdf`
   - Response Format: `File`
3. **Email** (SMTP / Gmail / Outlook) node:
   - To: vendor mailing list
   - Attach the PDF binary
   - Subject: `Cutlist for {{ designName }}`

To trigger this from the UI, add a custom button under *Workspace → Manufacture → Send to vendor* that calls this n8n webhook with the design id.

---

## 5. Render credits low → finance Slack ping

1. **Schedule** every hour
2. **HTTP Request**: `GET /api/v1/admin/overview` → `renderCredits`
3. **IF** `renderCredits < 50`:
   - **Slack → Post message** to `#finance`: `Render credits low: {{ renderCredits }} left. Top up at /admin.`

---

## 6. WhatsApp client status updates (BYOC)

When a work order moves to `shipped`, ping the homeowner via WhatsApp Cloud API:

1. **Webhook** node (audit forwarder)
2. **Filter**: `action == work_order.transition && meta.toState == 'shipped'`
3. **HTTP Request**: `GET /api/v1/projects/{{ meta.projectId }}` to fetch client phone (custom field)
4. **HTTP Request POST** to `https://graph.facebook.com/v18.0/<phone-id>/messages` with the WhatsApp template payload

---

## 7. Daily ops digest → email

Combine multiple endpoints into one daily email:

1. **Schedule** at 09:00
2. **HTTP Request** in parallel:
   - `GET /api/v1/admin/overview` (counts + credits)
   - `GET /api/v1/admin/lamnaplus-sync` (sync health)
   - `GET /api/v1/render?limit=20` (recent renders)
3. **Function**: build an HTML digest
4. **Email**: send to `ops@example.com`

---

## Setup

### Service account JWT

Create a dedicated `automation@your-org.lamna` user in LamnaPlus, give it the `admin` role, mint a long-lived JWT, and store it in n8n credentials. Rotate annually.

### Audit webhook (optional but ergonomic)

Add this snippet to `server/src/services/audit.service.ts → record()` to forward every audit event to a configurable webhook (already wired in some forks):

```ts
if (env.AUDIT_WEBHOOK_URL) {
  fetch(env.AUDIT_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  }).catch((err) => logger.warn({ err }, 'audit webhook failed'));
}
```

Then point `AUDIT_WEBHOOK_URL` at your n8n webhook node and you can drop the polling-based recipes above for true event-driven flows.

---

## REST surface reference (cheat sheet)

| Endpoint | What it returns |
|---|---|
| `GET  /api/v1/projects` | Local project metadata |
| `GET  /api/v1/designs?projectId=…` | Designs in a project |
| `GET  /api/v1/designs/{id}` | Latest design state JSON |
| `GET  /api/v1/designs/{id}/cutlist` | Cutlist JSON |
| `GET  /api/v1/designs/{id}/cutlist.pdf` | Cutlist PDF |
| `GET  /api/v1/designs/{id}/cnc/{vendor}` | CNC bundle for one vendor |
| `POST /api/v1/render` | Enqueue a render (still or 360°) |
| `GET  /api/v1/render` | List render jobs |
| `GET  /api/v1/work-orders` | Active work orders |
| `POST /api/v1/work-orders/{id}/transition` | Move to next state |
| `GET  /api/v1/admin/overview` | Org-wide counters + credits |
| `GET  /api/v1/admin/lamnaplus-sync` | Outbox health snapshot |
| `GET  /api/v1/admin/audit?action=…` | Filter audit log |

Headers expected on every call:

```
Authorization: Bearer <service-account-jwt>
Content-Type:  application/json
```

---

## Templates

The `templates/` subfolder ships ready-to-import flows:

- `n8n-design-create-to-hubspot.json`
- `n8n-render-done-to-slack.json`
- `n8n-work-order-to-erp.json`
- `zapier-render-credits-low.zap.json`

Import them via *n8n → Workflows → Import from file* and replace the credentials placeholders with your own.
