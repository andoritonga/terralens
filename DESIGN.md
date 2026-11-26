# TerraLens Design System (Google Cloud Console + Focused Liquid Glass)

## Design Read
Reading this as: interactive cloud architecture and Terraform handover studio for Cloud and DevOps engineers, in a Google Cloud Console Material-3 + refractive Liquid Glass focal-layer language, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Three Dials
- **ENERGY 2 (Balanced):** Crisp Google Cloud Console Light-default workspace (`#F1F3F4` canvas, `#FFFFFF` cards, `#1A73E8` Google Blue accent) with full Dark Console parity (`#17181B` / `#202124` / `#8AB4F8`) and refractive Liquid Glass on two focal floating layers.
- **RHYTHM 2 (Structured Variation):** Minimal 48px GCP Console Top App Bar paired with a persistent collapsible 248px / 60px Left Navigation Menu (and 280px mobile slide-over drawer), auto-collapsing to 60px inside Scaffolder and Draw.io studios, full-bleed topology canvas with docked command bar, contextual inspector drawer, and responsive X-Ray bottom sheet (collapsed by default on mobile).
- **MOTION 1 (Hover and State Transitions Only):** 150ms cubic-bezier state transitions on interactive controls and panels; zero endless loops or pulsing animations; full `prefers-reduced-motion: reduce` support.

## Core Palette (R-29: 2 Core Colors + 1 Accent + Neutrals)
- **Neutrals (Light Default):** Canvas `#F1F3F4`, Surface `#FFFFFF`, Elevated `#F8F9FA`, Border `#DADCE0`, Primary Ink `#202124`, Secondary Ink `#474B50`, Muted Ink `#5F6368`.
- **Neutrals (Dark Parity):** Canvas `#17181B`, Surface `#202124`, Elevated `#292A2D`, Border `#3C4043`, Primary Ink `#E8EAED`, Secondary Ink `#BDC1C6`, Muted Ink `#9AA0A6`.
- **Deliberate Accent (Core 1):** Google Cloud Blue `#1A73E8` (Light, white text `#FFFFFF`) / `#8AB4F8` (Dark, dark ink `#17181B`), reserved for active mode tabs, primary upload/download CTAs, and selected node focus rings.
- **Multi-Cloud Semantic Partner (Core 2):** Alibaba Cloud Burnt Orange `#C2410C` (Light) / `#FB923C` (Dark), used strictly on Alibaba Cloud provider identifiers.
- **Audit Status Tokens:** High `#B3261E` / `#F28B82`, Medium `#8F4B00` / `#FDD663`, Pass `#137333` / `#81C995`.

## Typography (R-06)
- **UI Sans:** `Plus Jakarta Sans` for approachable geometric legibility matching Google Cloud product interfaces.
- **Technical Mono:** `IBM Plex Mono` for HCL blocks, CIDRs, and `file:line` pointers where `0`/`O` and `1`/`l` must stay unambiguous.

## Liquid Glass Dose Cap (R-10: Max 2 Elements)
1. `.liquid-glass-dock`: Docked Canvas Command Bar positioned above the topology viewport (0px occlusion over diagram nodes).
2. `.liquid-glass-inspector`: Contextual Resource Inspector Sheet docked beside the canvas on desktop (and as a bottom sheet on mobile) when a node is selected.
All other structural surfaces (48px Top App Bar, GCP Side Nav rail/drawer, X-Ray drawer, resource cards, scaffolder panel, drag-drop overlay) remain solid matte GCP Console surfaces.

## Radius Scale (R-11)
- `16px`: Floating Liquid Glass Dock and Floating Inspector Sheet.
- `12px`: VPC/Subnet containers and Resource cards.
- `8px`: Buttons, form inputs, selects, and inner code wells.
- `6px`: Compact semantic status badges and CIDR tags.

## R-31 One-Line Decision Reasons
- **Why GCP Light + Dark Parity (R-21):** Cloud architects use Google Cloud Console in bright offices and dark ops rooms, so a crisp Light default with verified Dark parity serves both environments.
- **Why Focused Liquid Glass on 2 Overlays Only (R-10):** Putting refractive blur solely on the floating Canvas Dock and Resource Inspector establishes true spatial depth above the pan/zoom topology without flattening the workspace.
- **Why Plus Jakarta Sans + IBM Plex Mono (R-06):** Humanist geometric proportions pair cleanly with Google Cloud UI density while IBM Plex Mono keeps HCL code and IP CIDRs scannable.
- **Why Custom Geometric SVG Icons (R-04):** Bespoke cloud architecture icons (VPC hub, Kubernetes hex, SQL cylinder, shield, bucket) replace generic thin-stroke library defaults and align with GCP service iconography.
- **Why No Dot Grid or Left Stripes (R-07, R-01):** A calm matte canvas and border-framed GCP cards prevent visual clutter when rendering nested VPCs, edges, and CIDR tags.
- **Why MOTION 1 (R-19):** Static directional edges and fast 150ms hover transitions keep complex 350-resource topologies calm and readable without distracting animated loops.
