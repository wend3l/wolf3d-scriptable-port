# Security

The game page runs offline in Scriptable's WebView under a strict Content Security Policy:
`default-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'`. Images and media come only from `data:` URIs,
and scripts are inline only. The page makes no network requests. The launcher only reads and writes its own folder,
*Scriptable/Wolf3DScriptablePort*. It accepts only `prefs.json` and `slot-N.json` writes from the page, and copies
only files named like the game's data files when you import them.

Please report vulnerabilities privately through GitHub's "Report a vulnerability" (Security tab) rather than in a public issue.
Never attach game data files to a report.
