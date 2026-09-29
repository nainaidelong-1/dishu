# S1 / S2 visual comparison v001

Both captures use Microsoft Edge through Playwright at 1440 × 900, device scale factor 1, light theme, and the browser preview sample workspace's README.md. The S2 capture follows the same open-workspace and open-README interaction as S1.

- **Header:** S1 used a pale translucent strip. S2 uses a solid ink-blue bar with a brighter document mark, light navigation text, and a high-contrast folder action.
- **Sidebar:** S2 separates navigation with a cooler slate surface. The sorting/filter controls sit in a contained panel; the selected README row has more spacing, a stronger blue edge, and a clearer filled state.
- **Document tabs:** The tab row now sits on a blue-gray dock. The selected README is a larger white tab with a blue leading edge and a clear border; inactive tabs remain quiet.
- **Editing controls:** The file path and encoding/view actions occupy a distinct context row. The formatting row has more vertical room, a separate tinted surface, and individually grouped buttons with visible boundaries.
- **Reading canvas:** S1 showed the preview directly on a plain white region. S2 places the rendered README on a rounded white paper surface inside a tinted reading stage. The source editor also sits inside a rounded, bordered surface.

At normal 1440 × 900 scale, all five target regions are visibly different from S1. The active document, editing controls, and README content remain legible, with no visible clipping in the baseline viewport.

See [before-v001.png](../S1/before-v001.png), [after-v001.png](after-v001.png), and [capture-note-v001.md](capture-note-v001.md) for the paired evidence and hashes.
