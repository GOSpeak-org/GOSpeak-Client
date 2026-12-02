// Bridges the page's client log into the desktop host (ClientLog.Append).
//
// The page keeps its own IndexedDB copy (@gospeak/web utils/clientLog); this
// preload adds the host's copy, which is the only one readable after the
// WebView dies — the native crash window reads it.
//
// Exposure: MyGo runs PreloadScript in the page's main world, next to
// window.mygo, so anything defined here is reachable by every script in the
// page. The bridge is therefore one frozen namespace with a whitelist of
// methods instead of loose global functions, and it never republishes or
// widens window.mygo:
//
//   window.__gospeakHostLog.enqueue(entry)    append one log entry
//   window.__gospeakHostLog.reportFatal(r, d) ask the host for the crash window
//
// (There used to be a bare window.__gospeakReportFatal hook as well; it is
// gone, the fatal path lives in the namespace above with everything else.)
(() => {
	const runtime = window.mygo;
	if (!runtime) return;

	const MAX_ENTRIES = 1000;
	// A failed Append must not strand its entry: the queue is only drained by
	// new log traffic, so a quiet page would lose it forever.
	const RETRY_MS = 2000;
	const queue = [];
	let flushing = false;
	let retryTimer = null;

	const scheduleRetry = () => {
		if (retryTimer !== null) return;
		retryTimer = setTimeout(() => {
			retryTimer = null;
			void flush();
		}, RETRY_MS);
	};

	const drop = (entry) => {
		// The ring may have trimmed the queue (or another flush moved it on)
		// while the call was in flight, so drop by identity, not by index.
		if (queue[0] === entry) {
			queue.shift();
			return;
		}
		const index = queue.indexOf(entry);
		if (index >= 0) queue.splice(index, 1);
	};

	const flush = async () => {
		if (queue.length === 0) return;
		if (flushing) {
			// The run in flight keeps draining; make sure it is looked at again
			// in case it is already past its last await.
			scheduleRetry();
			return;
		}
		flushing = true;
		try {
			while (queue.length > 0) {
				const entry = queue[0];
				try {
					await runtime.call("ClientLog.Append", entry);
				} catch {
					// Host not ready yet, or the call was rejected: keep the entry
					// at the head of the ring and retry later.
					scheduleRetry();
					return;
				}
				drop(entry);
			}
		} finally {
			flushing = false;
		}
	};

	const enqueue = (entry) => {
		queue.push(entry);
		// A failing host must not grow the queue without bound; drop the oldest.
		if (queue.length > MAX_ENTRIES) queue.splice(0, queue.length - MAX_ENTRIES);
		void flush();
	};

	// The page's reporter calls this once it decides the failure is fatal.
	const reportFatal = (reason, detail) => {
		try {
			void runtime.call(
				"ClientLog.ReportFatal",
				String(reason ?? ""),
				String(detail ?? ""),
			);
		} catch {
			// Nothing left to do: the host window is the last resort.
		}
	};

	// Freeze + non-writable/non-configurable: an injected script cannot swap a
	// method for its own or attach more bindings through this namespace.
	const bridge = Object.freeze({ enqueue, reportFatal });
	Object.defineProperty(window, "__gospeakHostLog", {
		value: bridge,
		writable: false,
		configurable: false,
		enumerable: false,
	});
})();
