# TerraLens - Zero-Upload Terraform Handover Visualizer & Multi-Cloud Studio

**Live Demo:** [https://tf.ritonga.ai.id](https://tf.ritonga.ai.id)

**TerraLens** is a 100% client-side, zero-upload Terraform architecture visualization, handover X-Ray & static security auditor, and modular Landing Zone scaffolder engineered specifically for **Google Cloud (`google`)** and **Alibaba Cloud (`alicloud`)**, with lightweight recognition for **AWS** and **Azure**.

> **Zero-Upload NDA Guarantee:** All HCL2 parsing, local `./modules/*` expansion, topology layout, security auditing, and `.zip` blueprint generation execute strictly inside your browser's Web Worker RAM (`Content-Security-Policy: connect-src 'self' data: blob:`). Zero bytes of client `.tf` or `.tfvars` code are ever sent to any external server or AI API.

---

## Key Capabilities

1. **Mode 1: Handover Visualizer & X-Ray**
   - Drag & drop a full Terraform repository folder or `.zip` archive (`.tf`, `.tfvars`, `*.tfvars.json`, local `modules/`).
   - Automatic filtering of `.terraform/`, `.git/`, binaries, and `*.tfstate` files.
   - Multi-environment root detection (`envs/prod`, `envs/dev`) with an instant Root Selector.
   - Nested CAD-style VPC & Subnet/VSwitch containers (`@xyflow/react`), Blast-Radius upstream/downstream highlighting, and `file:line` source code inspection.
   - Handover X-Ray panel covering Remote State Backend, Module Tree, Variables & `.tfvars` checklist, Outputs, and CIS-aligned Security Audit (`GCP-NET-001`, `GCP-STR-001`, `GCP-SQL-001`, `GCP-GKE-001`, `ALI-NET-001`, `ALI-OSS-001`, `ALI-RDS-001`, `ALI-ECS-001`, plus hardcoded key detection).
   - Export topology as **PNG / SVG**, editable **`.drawio` XML (`mxfile`)**, **Handover Markdown (`.md`)**, or **A4 Printable PDF**.

2. **Mode 2: Landing Zone Scaffolder (`google` & `alicloud`)**
   - Interactive configurator for enterprise Landing Zone presets (`GCP GKE`, `GCP Cloud Run + Cloud Armor`, `Alibaba Cloud ACK`, `Alibaba Cloud 3-Tier ALB + ECS + RDS`).
   - Live topology preview, generated `.tf` file explorer, `.drawio` export, and 1-click `.zip` export with **0 HIGH security findings**.

3. **Mode 3: Draw.io to Terraform Converter (`google` & `alicloud`)**
   - Parses `.drawio`, compressed deflate `.drawio`, `.xml`, and `.drawio.svg` diagrams 100% client-side.
   - Detects GCP & Alibaba Cloud stencils, CIDR blocks, geometric VPC/Subnet/VSwitch containment, and directional edges (`depends_on`), with interactive resource mapping overrides, live topology preview, 0-HIGH-finding HCL generation, and 1-click `.zip` export.

---

## Local Development & Verification

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit, scaffolder, and 350-resource benchmark tests
npm run build    # Type-check (tsc --noEmit) and build production dist/
```

## Cloudflare Workers Deployment

Configured via `wrangler.jsonc` and `public/_headers` for static edge delivery:

```bash
npm run deploy
```
