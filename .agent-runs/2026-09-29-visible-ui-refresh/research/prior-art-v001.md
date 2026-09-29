# Prior-art research v001

**Prepared by:** Controller fallback after three accepted Planner assignments produced no artifacts. The sources below were opened and inspected directly by the Controller; no findings are attributed to those Planner agents.

**Access date:** 2026-09-29. GitHub commit API was not accessible in the research browser, so the best available revision references are the repository branches (`master` and `main`). No upstream code was copied, installed, run, or added to this app.

## 1. MUI theming guidance

- Repository: [mui/material-ui](https://github.com/mui/material-ui), best available ref `master`.
- Inspected file: [skills/material-ui-theming/AGENTS.md](https://github.com/mui/material-ui/blob/master/skills/material-ui-theming/AGENTS.md). It describes a theme as shared palette, typography, spacing, shape, breakpoints, and component defaults, and recommends color schemes/CSS variables for system-driven light and dark themes.
- License: repository [LICENSE](https://github.com/mui/material-ui/blob/master/LICENSE) identifies MIT. This work uses only design principles and does not copy code.
- Transferable idea: make surface, accent, type, spacing, and shape decisions work as one system. This directly addresses why isolated shadow/color edits were hard to perceive.
- Fit and cost: strong fit for the app's existing CSS custom properties and `light-dark()` theme approach; low adaptation cost. Apply the hierarchy in local CSS without adding MUI, bundle weight, or runtime dependencies.
- Limits: MUI guidance describes a full React component library. Adopting its component API would expand this lightweight Tauri app unnecessarily; its conventions still need visual review in this app's Chinese Markdown content and compact window sizes.

## 2. Material Web / Material 3

- Repository: [material-components/material-web](https://github.com/material-components/material-web), best available ref `main`.
- Inspected file: [README.md](https://raw.githubusercontent.com/material-components/material-web/main/README.md). It identifies Material 3 as its design basis and links to component and browser-support documentation. The README also says the project is in maintenance mode pending new maintainers.
- License: repository [LICENSE](https://github.com/material-components/material-web/blob/main/LICENSE) is Apache-2.0. No component code is reused.
- Transferable idea: use a restrained, consistent color system and make interactive states part of the visual system rather than adding arbitrary effects to individual controls.
- Fit and cost: useful as a design reference for active, hover, focus, and selected states in the existing CSS; low cost when expressed with current CSS variables and native transitions.
- Limits: the source is a component library, not an app-layout template; the maintenance status is a reason to avoid adopting it as a dependency. Google's visual language should be adapted to this reading tool instead of copied literally.

## Recommendation

Use the token and state-feedback principles from these sources to redesign the visible workspace as a whole: distinguish navigation, document chrome, editing controls, and reading canvas with clearer surfaces, stronger type/spacing hierarchy, and consistent active/focus states. Keep implementation in local CSS and preserve the existing functionality and theme preference.
