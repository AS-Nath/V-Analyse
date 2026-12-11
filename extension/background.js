const API_BASE = "http://localhost:4000";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "SYNC_MARKS") return false;

  (async () => {
    try {
      const stored = await chrome.storage.local.get("syncToken");
      const token = String(message.token || stored.syncToken || "").trim();
      if (!token) {
        sendResponse({ ok: false, status: 401, error: "Sync token is required. Copy it from your V-Analyse dashboard." });
        return;
      }

      const response = await fetch(`${API_BASE}/api/extension/sync-marks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify(message.payload),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        sendResponse({
          ok: false,
          status: response.status,
          error: body.error || `Sync failed with HTTP ${response.status}`,
        });
        return;
      }

      sendResponse({ ok: true, result: body });
    } catch (err) {
      sendResponse({
        ok: false,
        status: 0,
        error: err && err.message ? err.message : "Could not reach V-Analyse server at http://localhost:4000.",
      });
    }
  })();

  return true;
});
