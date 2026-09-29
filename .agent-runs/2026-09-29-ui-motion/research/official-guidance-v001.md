# Official UI Guidance Research — mdreader UI Motion Run

- Checked: 2026-09-29
- Scope: desktop reading/editor shell, document tabs, navigation, and motion feedback
- Status: official guidance captured; GitHub prior-art review is being prepared by the Planner

## Google Material Design 3

- [Material Design 3](https://m3.material.io/) describes the design system as open source and its current M3 Expressive direction as combining adaptive components, flexible typography, color, shape, and motion. For mdreader, use this as a reminder to make hierarchy and interaction states coherent across the app, not to copy the mobile component shapes or use color decoratively.
- [Material motion overview](https://m3.material.io/styles/motion/overview) is the official motion entry point. The page is client-rendered, so only its public URL and the official M3 overview were independently readable in this research pass.

## Apple Human Interface Guidelines

- [Motion](https://developer.apple.com/design/human-interface-guidelines/motion) recommends purposeful, brief motion that follows the action and provides feedback. It warns against gratuitous animation, says motion should be optional, and recommends alternatives so motion is not the only way status is communicated.
- [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) provides guidance for creating hierarchy with alignment, spacing, grouping, and background treatments. Apply it to separate navigation, document controls, and the reading surface.
- [Materials](https://developer.apple.com/design/human-interface-guidelines/materials) describes materials as a way to establish layering and distinguish controls from content; translucency should be used carefully to preserve legibility.
- [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) covers navigation hierarchy, sizing, and visibility. Keep the workspace tree visually distinct while allowing the reading surface to remain primary.
- [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) recommends grouping actions by hierarchy and placement. Apply this to primary navigation, document actions, and secondary controls.

## Web platform techniques

- [View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API) can animate between DOM states in a single-page application. [MDN's usage guide](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using) explicitly demonstrates checking support and keeping a fallback. Because mdreader runs in an embedded webview, any use must be progressive enhancement and must not block tab switching or editing.
- [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40media/prefers-reduced-motion) exposes the user's operating-system preference; motion should be shortened or removed under that setting.

## Design implications

1. Strengthen the shell's visual grouping and active states so a screenshot shows the redesign immediately.
2. Use distinct, restrained surfaces for navigation, document controls, and the reading canvas; preserve comfortable reading contrast and spacing.
3. Tie short transitions to meaningful actions such as switching tabs, opening a panel, and dragging a tab. Keep a nonanimated fallback and honor reduced motion.
4. Treat browser APIs as optional enhancements because WebView support can vary by installed runtime.
5. Preserve keyboard focus, clear labels, light/dark theme behavior, and all existing file/editor workflows.
