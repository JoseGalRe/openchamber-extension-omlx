---
name: oMLX for OpenChamber
description: Shared controls for the oMLX panel, full page and Work Status in OpenChamber.
colors:
  primary: "#5b8def"
  fg: "#e6e7ea"
  muted: "#8e939e"
  border: "rgba(128, 128, 128, 0.24)"
  success: "#3fb950"
  warning: "#d29922"
  error: "#e05252"
typography:
  title:
    fontFamily: "var(--oc-font, system-ui, -apple-system, sans-serif)"
    fontSize: "13px"
    fontWeight: 600
  body:
    fontFamily: "var(--oc-font, system-ui, -apple-system, sans-serif)"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  mono:
    fontFamily: "var(--oc-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)"
    fontSize: "12px"
rounded:
  xs: "3px"
  sm: "6px"
  md: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
components:
  card:
    rounded: "{rounded.md}"
    padding: "10px 12px"
  confirm-row:
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  icon-button:
    rounded: "{rounded.sm}"
    width: "28px"
    height: "28px"
---

# Design System: oMLX for OpenChamber

## Overview

The frames sit on OpenChamber's background and inherit its theme. Use the shared controls in
`src/frames/components/` and the styles in `src/frames/base.css` across surfaces.

## Colors

The values above are fallbacks for OpenChamber's `--oc-*` variables. Use the host's text colors for
messages and pair status dots with a label. Keep the two-pixel focus outline visible.

## Typography

Section titles use weight to stand out at body size. Use `.num` for tabular figures that change on
refresh and `.mono` for technical identifiers.

## Layout

- The panel uses a single column with 12px padding. Size content to the panel even on a wide desktop.
- Keep tabs and refresh in the header. Display the selected server above Models and Server. In Settings,
  give each saved server a radio card with separate edit and remove actions.
- Keep one inventory with busy resident models first, then idle resident models, then models on disk.
  Preserve server order within each group. Keep model IDs on one line with an ellipsis and retain the full
  text for assistive technology, tooltips and confirmations. Tint resident rows and include the residency label.
  Place the generation area chart above the inventory, alongside the counters when there is space. Use
  a labeled vertical scale and a dashed reference for the server average. Keep the time axis visible during
  idle periods and label missing readings explicitly.
- The full page centers the same content at up to 960px. Its padding changes from 20px 28px to 12px
  at viewport widths of 600px or less.
- Work Status starts at the height in `package.json` and asks the host to resize as its compact grid changes.
  Give each server a transparent, outlined card with a background tint only on hover. Show the address
  in the server name's tooltip and the card's accessible name. Publish refresh and open-panel controls
  in the host's section title. The SDK uses one label for the button, tooltip and accessible name.
  Use `↻` for refresh and `↗` for opening the panel. Keep the localized frame buttons available until
  the host accepts the controls.
  Fit the rate, a line chart and the peak on one row per server.
  Retain scrolling if resizing is unavailable.

## Elevation & Depth

Cards use a one-pixel border and a 3% foreground tint over the host surface. Use spacing to separate sections.

## Shapes

Cards and empty states share the largest radius. Confirmation rows and icon buttons use the middle radius.
Meters and loading placeholders use the smallest radius.

## Components

`Section` exposes its expanded state on the toggle. `IconButton` grows to 36px on coarse pointers.
`Meter` accepts percentages and hides itself for a missing value. Give the measurement a text label and
explain unavailable data where the value would normally appear.

## Do's and Don'ts

- Keep the active server and the target model identifiable when space is tight.
- Keep feedback readable with reduced motion enabled. A spinning icon alone cannot convey progress.
- Keep model operations and connection editing in the panel. Work Status monitors all saved servers.
