# Technical Specification: TerraLens - Zero-Upload Terraform Handover Visualizer & Multi-Cloud Blueprint Studio

## 1. Understanding Summary
- **Product Name & Domain:** **TerraLens** (`tf.ritonga.ai.id` / `terralens.ritonga.ai.id`)
- **Repository Path:** `/home/workspace/workspace/ando/terralens`
- **What is Being Built:** A zero-login, 100% client-side Terraform architecture visualization, handover X-Ray & static security audit, and modular Landing Zone scaffolding studio focused deeply on **Google Cloud (`google` / `google-beta`)** and **Alibaba Cloud (`alicloud`)**.
- **Why It Exists:** Accelerates comprehension of handed-over/inherited customer Terraform codebases without running the Terraform CLI or holding live cloud credentials; speeds up greenfield customer onboarding with modular Landing Zone blueprints; and showcases enterprise Cloud Architecture & Cloud Security engineering while filling the tooling gap for free `google` + `alicloud` visual Terraform workflows.
- **Target Users:** Cloud Engineers, DevOps/SREs, Solutions Architects, and Security Reviewers managing customer handovers and multi-cloud infrastructure.
- **MVP Feature Scope:**
  1. **Mode 1: Handover Visualizer & X-Ray:** Accept drag-and-drop project folders (`webkitRelativePath`) or `.zip` archives (`.tf`, `.tfvars`, `*.tfvars.json`, local `modules/`) -> render hierarchical compound topology diagrams (`Project/Account -> Region -> VPC -> Subnet/VSwitch -> Compute/GKE/ACK/DB/LB/Storage`), root-module selector for multi-environment repositories (`envs/dev`, `envs/prod`), interactive node inspection (`file:line` source jump & upstream/downstream blast-radius highlighting), Handover X-Ray inventory (modules, required/default variables, outputs, remote state backend), static security misconfiguration & hardcoded-secret warnings, and export to PNG/SVG + Handover Summary Report (Markdown / Print-PDF).
  2. **Mode 2: Landing Zone Scaffolder (`google` & `alicloud`):** Visual preset configurator for enterprise Landing Zones (VPC + Subnets/VSwitches, Cloud NAT/NAT Gateway, Firewall/Security Groups, GKE/ACK, Cloud SQL/ApsaraDB RDS, GCS/OSS remote backend) -> live topology preview on the shared canvas + one-click `.zip` download of modular HCL2 files (`envs/`, `modules/`, `variables.tf`, `outputs.tf`, `backend.tf`, `terraform.tfvars.example`).
- **Explicit Non-Goals:**
  - No live Cloud account connection, credential input/storage, or `terraform init/plan/apply` execution.
  - No `terraform.tfstate` ingestion (explicitly ignored for secret safety).
  - No two-way drag-and-drop AST rewriting of arbitrary legacy `.tf` files.
  - No backend database, server uploads, or external AI API calls.

---

## 2. Assumptions & Non-Functional Requirements

### 2.1 Explicit Assumptions
- **A1 (HCL2 Syntax):** Uploaded `.tf` files follow standard Terraform HCL2 syntax (Terraform v0.12+ / v1.x / OpenTofu).
- **A2 (Local vs. External Modules):** Local modules (`./modules/...` or `../...`) inside the uploaded folder/archive are parsed and expanded recursively; external Registry or Git modules whose source is not present locally render as External Module nodes with input/output edges without performing network fetches.
- **A3 (Static Expression Evaluation):** Static values, `.tfvars` / `*.tfvars.json` assignments, and simple `locals` references are resolved statically; dynamic `count`, `for_each`, and `dynamic` expressions display clear expression badges on resource nodes without failing.
- **A4 (Provider Scope & YAGNI):** Deep hierarchy nesting, CIS-aligned static security rules, and Landing Zone Scaffolder presets target `google` / `google-beta` and `alicloud`; `aws_*` and `azurerm_*` receive lightweight provider badge/icon and edge recognition via the pluggable registry; any unrecognized resource type renders gracefully as a generic resource node.
- **A5 (Bilingual Support):** Interface and exported Handover Summary Reports support Bahasa Indonesia (`ID`) and English (`EN`).

### 2.2 Non-Functional Requirements
- **Security & Privacy (Zero-Upload Sandbox):** 100% browser RAM execution (`0 bytes` uploaded to any server), enforced via strict HTTP `Content-Security-Policy` headers (`connect-src 'none'` / self-only static delivery in `public/_headers`), NDA-safe for enterprise client repositories, plus one-click in-memory session wipe.
- **Performance & Scale:** `< 2s` parse + layout inside a dedicated Browser Web Worker for projects up to ~100 `.tf` files / ~300–500 resources (protected by a 20 MB text / 1,000-file safety cap and automatic container collapse above 150 resources); unlimited concurrent users via stateless edge hosting.
- **Reliability & Availability:** Deployed statically on Cloudflare Workers Static Assets (`$0/month`), operating completely offline once loaded in the browser.
- **Maintainability:** Pure TypeScript + React 18 + Vite + Tailwind CSS + `@xyflow/react` + `dagre` + `jszip`, designed for a single maintainer with declarative provider catalogs.

---

## 3. Decision Log
| ID | Decision | Alternatives Considered | Rationale |
|----|----------|-------------------------|-----------|
| **D1** | Focus domain on **Terraform Handover Visualizer & Multi-Cloud Blueprint Studio for GCP + Alibaba Cloud** | General consumer utilities (split bill, severance calculator), domain security scanner, P2P file drop | Directly solves upcoming customer handover & onboarding work; `google` + `alicloud` niche has minimal free tooling; strong Cloud Architect & Security portfolio showcase. |
| **D2** | Accept **Project Folder / `.zip` input** (`.tf`, `.tfvars`, local `modules/`) | Single flat `.tf` files only, or requiring `tfplan.json` / `.tfstate` | Matches real Git repository handovers without requiring live Cloud access or local Terraform CLI execution. |
| **D3** | **Dual-mode studio** (Read-Only Handover Visualizer + X-Ray/Security Audit + Clean Blueprint Scaffolder) | Minimalist diagram-only without audit, or two-way drag-and-drop AST rewriting of legacy `.tf` files | Delivers high reliability without corrupting complex legacy HCL formatting, while providing actionable handover audit value and clean greenfield scaffolding. |
| **D4** | **100% Client-Side Zero-Upload NFR baseline** hosted on Cloudflare Edge (`$0/month`) | External AI API integration (BYOK), or server-persisted shareable links in D1/KV | Guarantees strict NDA compliance for enterprise client infrastructure code (zero leak risk) with zero backend maintenance cost. |
| **D5** | Lock project name as **TerraLens** (`tf.ritonga.ai.id`) | `InfraRay`, `HCLens`, `TerraStudio`, `TerraForge`, `StackSight`, `TerraPeta`, `BedahTF`, `TerraCetak`, `AtlasHCL` | Clean, memorable globally and locally; immediately communicates inspecting and mapping Terraform codebases. |
| **D6** | **Pure TypeScript HCL2 Lexer/Recursive-Descent AST Engine in Web Worker + `@xyflow/react` + `dagre` SPA** | Go `hashicorp/hcl/v2` compiled to `.wasm`, or Astro + static Mermaid/SVG output | Single TypeScript toolchain, lightweight bundle, enforces strict CSP without `wasm-unsafe-eval`, and enables interactive compound VPC containers and blast-radius highlighting. |
| **D7** | **Pluggable `ProviderRegistry`** with deep `google` + `alicloud` v1 support and lightweight `aws_*` / `azurerm_*` badge recognition | Full 4-cloud (GCP, Alibaba, AWS, Azure) deep rules & presets from day one | Applies YAGNI to keep v1 sharp and timely while ensuring the architecture cleanly accommodates future provider modules. |

---

## 4. Final Architecture & Technical Design

### 4.1 Project Directory Structure (`/home/workspace/workspace/ando/terralens`)
```text
terralens/
├── public/
│   ├── _headers                        # Strict CSP (connect-src 'none' / 'self') & security headers
│   ├── favicon.svg                     # TerraLens icon
│   └── robots.txt
├── src/
│   ├── worker/
│   │   └── hclWorker.ts                # Web Worker running parsing, resolution, audit & dagre layout
│   ├── engine/
│   │   ├── lexer.ts                    # HCL2 tokenizer (nested braces, heredocs <<-EOF, comments)
│   │   ├── parser.ts                   # Fault-tolerant recursive-descent AST parser (file:line tracking)
│   │   ├── resolver.ts                 # Local module linker, variable/tfvars/locals static evaluator
│   │   ├── graphBuilder.ts             # Constructs canonical InfraGraph + dependency & containment edges
│   │   └── securityAuditor.ts          # Static misconfiguration & hardcoded-secret rule runner
│   ├── providers/
│   │   ├── types.ts                    # ProviderPlugin, ContainmentRule, SecurityRule interfaces
│   │   ├── registry.ts                 # Pluggable ProviderRegistry + generic node fallback
│   │   ├── gcp.ts                      # Deep GCP (google / google-beta) hierarchy & security rules
│   │   ├── alicloud.ts                 # Deep Alibaba Cloud (alicloud) hierarchy & security rules
│   │   └── basicCloudBadges.ts         # Lightweight aws_* and azurerm_* badge/icon & edge recognition
│   ├── scaffolder/
│   │   ├── presets/                    # Modular Landing Zone templates for GCP & Alibaba Cloud
│   │   ├── generator.ts                # Renders clean modular HCL2 files + live InfraGraph preview
│   │   └── zipExporter.ts              # Packages scaffolded project into a downloadable .zip via jszip
│   ├── components/
│   │   ├── CanvasTopology.tsx          # @xyflow/react compound node canvas, blast-radius & zoom controls
│   │   ├── HandoverXRayPanel.tsx       # Modules, variables, outputs, backend & security findings tabs
│   │   ├── ScaffolderStudio.tsx        # Visual Landing Zone configurator for GCP & Alibaba Cloud
│   │   └── ReportExporter.tsx          # PNG/SVG diagram export + Markdown / Print-PDF handover report
│   ├── App.tsx                         # Studio shell, mode switcher, ID/EN toggle, memory wipe
│   └── main.tsx
├── tests/
│   ├── engine/                         # Lexer, parser, resolver, graphBuilder & auditor unit tests
│   ├── scaffolder/                     # Generated HCL2 syntax validity tests
│   └── fixtures/                       # Multi-module GCP & Alibaba Cloud sample handover repos
├── package.json
├── tsconfig.json
├── vite.config.ts
└── wrangler.jsonc                      # Cloudflare Workers Static Assets deployment config
```

### 4.2 Canonical `InfraGraph` Model & Data Flow
Both Studio modes compile down to one shared in-memory `InfraGraph` structure:
- `containers`: Hierarchical boundary nodes (`project`/`account`, `region`, `vpc`, `subnet`/`vswitch`, `module`).
- `nodes`: Resource nodes with `id`, `provider`, `type`, `name`, `parentContainerId`, `sourceLocation` (`file:line`), resolved attributes, and expression badges (`count`/`for_each`/`dynamic`).
- `edges`: Directed relationships categorized as `reference` (implicit HCL attribute reference) or `depends_on` (explicit).
- `modules`, `variables`, `outputs`, `backend`: Structured handover inventory metadata.
- `securityFindings`: Static warnings with severity (`HIGH`, `MEDIUM`, `LOW`), affected node `id`, `file:line`, and remediation hint.
- `parseWarnings`: Non-fatal per-file syntax diagnostics.

#### Data Flow (Mode 1: Handover Visualizer & X-Ray)
1. **Local Ingestion:** User drops a project folder or `.zip` archive -> main thread filters allowed extensions (`.tf`, `.tfvars`, `*.tfvars.json`), builds `VirtualFileMap` in RAM, and posts it to `hclWorker.ts`.
2. **Parse & Resolve:** Worker tokenizes and parses each file into an AST, links `./modules/*` paths, applies `.tfvars` and `locals` overrides, and extracts resource dependencies.
3. **Classify, Audit & Layout:** `ProviderRegistry` assigns parent containers (e.g., `google_compute_subnetwork` inside `google_compute_network`; `alicloud_vswitch` inside `alicloud_vpc`), executes static security rules, and computes compound coordinates via `dagre`.
4. **Render & Export:** UI renders the interactive `@xyflow/react` canvas (click node -> view `file:line` & highlight upstream/downstream blast radius) alongside `HandoverXRayPanel`, ready for PNG/SVG or Markdown/Print-PDF report export.

#### Data Flow (Mode 2: Landing Zone Scaffolder)
1. User selects cloud target (**GCP** or **Alibaba Cloud**), chooses an enterprise preset (e.g., Standard VPC + GKE/ACK + Cloud SQL/ApsaraDB RDS + Remote State), and configures CIDR/region/security toggles.
2. `generator.ts` emits modular HCL2 files (`envs/`, `modules/`, `variables.tf`, `outputs.tf`, `backend.tf`, `terraform.tfvars.example`) and feeds them through the same `InfraGraph` pipeline for live visual preview.
3. User clicks **Download `.zip`** to export the ready-to-use repository package via `zipExporter.ts`.

### 4.3 Error Handling, Edge Cases & Risk Mitigations
- **Fault-Tolerant Per-File Parsing:** A syntax error in one `.tf` file records an entry in `parseWarnings` (`file:line`) while remaining valid files continue rendering normally.
- **Noise & Secret Exclusion:** `.terraform/`, `.git/`, provider binaries, and `*.tfstate` / `*.tfstate.backup` are dropped automatically during ingestion before reaching the worker.
- **Multi-Environment Repositories:** Automatic root-directory detection (`envs/dev`, `envs/prod`, `stacks/*`) powers a **Root Selector** dropdown so environments never overlap on the same canvas.
- **Recursive Modules & Dynamic Loops:** A `maxDepth = 10` module traversal guard prevents circular module infinite loops; runtime `for_each`/`count`/`dynamic` blocks render cleanly with expression badges.
- **Browser Memory & Canvas Scale Limits:** Ingestion enforces a `20 MB` active HCL text / `1,000` file cap against zip bombs; canvases exceeding `150` resources automatically collapse inner module/VPC containers to preserve `< 2s` rendering and 60fps pan/zoom.

### 4.4 Testing Strategy (`Vitest`)
- **Unit Tests:** Verify HCL2 lexer/parser coverage (nested blocks, heredocs `<<-EOF`, comments, `locals`, cross-module references, fault-tolerant partial recovery), `ProviderRegistry` containment & security audit rules for `google` and `alicloud`, and HCL2 validity of all Scaffolder-generated files.
- **Fixture Integration Tests:** Run end-to-end worker pipeline benchmarks against realistic multi-module GCP & Alibaba Cloud handover fixture repos (including multi-env roots and injected syntax errors) to assert `InfraGraph` accuracy and `< 2s` completion time.
