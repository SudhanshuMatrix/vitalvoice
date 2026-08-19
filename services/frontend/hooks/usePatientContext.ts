import { useEffect, useState, useCallback } from "react";
import { contextManager, PreparedPatientContext } from "../lib/context/context-manager";
import { useDashboardEvents } from "../lib/dashboardSocket";

export function usePatientContext(historyId: string | null, patientToken?: string) {
	const [context, setContext] = useState<PreparedPatientContext | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const reloadContext = useCallback(async () => {
		if (!historyId) return;
		setLoading(true);
		try {
			const prepared = await contextManager.generatePreparedContext(historyId, patientToken);
			setContext(prepared);
			setError(null);
		} catch (err: any) {
			console.error("[usePatientContext] Failed to load prepared context", err);
			setError(err.message || "Failed to load patient context");
		} finally {
			setLoading(false);
		}
	}, [historyId, patientToken]);

	// Listen to real-time events on the Go backend dashboard socket
	const events = useDashboardEvents(historyId);

	// Automatically reload the patient context whenever a sync event is received
	useEffect(() => {
		if (events.length > 0) {
			reloadContext();
		}
	}, [events, reloadContext]);

	useEffect(() => {
		if (historyId) {
			reloadContext();
		} else {
			setContext(null);
		}
	}, [historyId, reloadContext]);

	return {
		context,
		loading,
		error,
		reloadContext,
		events,
	};
}
