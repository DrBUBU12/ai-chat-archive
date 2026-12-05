# Install and distribution

English | [中文](INSTALL.zh.md)

## Personal use (during development)

1. Open `chrome://extensions`
2. Turn on "Developer mode" in the top-right corner
3. Click "Load unpacked" and select the repository root (the folder with `manifest.json`)
4. An "AI Chat Archive" icon appears in the toolbar; click it to open the side panel

After changing code, go back to `chrome://extensions` and click the refresh button on the extension card. If you changed `manifest.json` or a content script, also refresh any open chat pages.

## Sharing with someone else

```bash
npm run package
```

This produces `dist/ai-chat-archive-vX.Y.Z.zip`. The recipient should:

1. Unzip it into any directory
2. `chrome://extensions` → Developer mode → Load unpacked → select the unzipped directory

> Why not a `.crx`: Chrome blocks crx installs that don't come from the store. Loading unpacked is the simplest method that is least likely to be blocked.

## Compatibility

- Chrome / Edge 116 or newer (`sidePanel` API and content-script `world: "MAIN"`)
- Firefox / Safari are not supported: the extension relies on Chrome-specific `sidePanel` behaviour and the MAIN-world content script

## Permissions

| Permission | Purpose |
|---|---|
| `sidePanel` | Persistent search panel on the right |
| `tabs` | Read the current tab for "Save this page" and open original conversations |
| `contextMenus` | "Save to AI Chat Archive" in the text-selection context menu |
| `unlimitedStorage` | Store many conversations in IndexedDB |
| `host_permissions` | Inject capture scripts on the four chat sites and the button on Google search pages |

The extension does not read cookies and sends no network requests to third parties; all data stays on your machine.
