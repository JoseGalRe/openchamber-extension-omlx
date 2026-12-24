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

- The panel uses a single column. Keep 12px around the header and 16px around the tab content.
  Keep 12px side margins in the full-screen dialog. Size content to the panel even on a wide desktop.
  Include the vertical scrollbar in the outer margin so both edges stay aligned across long and short tabs.
- Keep SDK tabs and refresh in the header. On narrow panels, center each tab in a grid and retain the SDK
  font size. Display the selected server above Models, Library and Server. In Settings,
  give each saved server a radio card with separate edit and remove actions.
- Place a settings gear next to the residency action on each chat model. Keep the dialog header and footer
  visible as settings scroll. Use the full panel on narrow screens. Show the model ID, server and residency,
  and distinguish native capacity and server limits from local context and output settings. Pair sliders with
  numeric inputs and individual reset buttons. Empty values inherit defaults. Group advanced controls in
  expandable sections and confirm diagnostic inference inline with the server and model names.
- Keep Catalog, Downloads and Disk together under Library. Show the source and search term first,
  then optional filters. Show five rows per page in each list. Truncate long names on Disk to one line
  with an ellipsis. Name the server, model and size when confirming file deletion.
- Sort the inventory with busy resident models first, then idle resident models, then models on disk.
  Show five models per page. Put navigation above the rows only when there is more than one page.
  Preserve server order within each group. Keep model IDs on one line with an ellipsis and retain the full
  text for assistive technology, tooltips and confirmations. Tint resident rows and include the residency label.
  Place the generation area chart above the inventory, alongside the counters when there is space. Use
  a labeled vertical scale and a dashed reference for the server average. Keep the time axis visible during
  idle periods and label missing readings explicitly.
- The full page centers the same content at up to 960px with 20px vertical and 28px horizontal padding.
  At viewport widths of 600px or less, use the panel spacing.
- In Usage, keep all server rows above the selected history. Pair the selected tint with a pressed state,
  move memory below the counters at narrow widths and keep period controls available on mobile.
  Provide exact interval counts alongside the chart. Keep request details separate from historical totals.
- Work Status starts at the height in `package.json` and asks the host to resize as its compact grid changes.
  Give each server a transparent, outlined card with a background tint only on hover. Show the address
  in the server name's tooltip and the card's accessible name. Publish `↻` in the host's section title.
  Keep the localized refresh button available until the host accepts the control.
  The name and chevron toggle details. Keep current activity and speed visible when collapsed and remember
  the choice per server on this device. Give the rest of the card a separate keyboard action to open Models.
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
