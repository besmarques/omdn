import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';

const AdminEditorDrawerContext = createContext(null);

export function AdminEditorDrawerFooter({ children }) {
	return (
		<footer className="flex shrink-0 items-center justify-end gap-2 border-t bg-background px-6 py-4">
			{children}
		</footer>
	);
}

export function AdminEditorDrawerProvider({
	children,
	sidebarCollapsed,
}) {
	const [editor, setEditor] = useState(null);
	const panelRef = useRef(null);
	const previousFocusRef = useRef(null);

	const openEditor = useCallback((nextEditor) => {
		setEditor(nextEditor);
	}, []);

	const closeEditor = useCallback(() => {
		setEditor(null);
	}, []);

	useEffect(() => {
		if (!editor) {
			return undefined;
		}

		previousFocusRef.current = globalThis.document?.activeElement ?? null;
		const previousOverflow = globalThis.document?.body?.style.overflow;

		if (globalThis.document?.body) {
			globalThis.document.body.style.overflow = 'hidden';
		}

		queueMicrotask(() => panelRef.current?.focus());

		return () => {
			if (globalThis.document?.body) {
				globalThis.document.body.style.overflow = previousOverflow ?? '';
			}

			previousFocusRef.current?.focus?.();
		};
	}, [editor]);

	const contextValue = useMemo(
		() => ({
			closeEditor,
			isEditorOpen: Boolean(editor),
			openEditor,
		}),
		[closeEditor, editor, openEditor],
	);

	return (
		<AdminEditorDrawerContext.Provider value={contextValue}>
			{children}

			{editor && (
				<>
					<div
						aria-hidden="true"
						className="fixed inset-0 z-40 cursor-default bg-black/5"
					/>

					<section
						aria-describedby={editor.description ? 'admin-editor-drawer-description' : undefined}
						aria-labelledby="admin-editor-drawer-title"
						aria-modal="true"
						className={`fixed bottom-0 right-0 top-10 z-50 grid min-w-0 grid-rows-[auto_minmax(0,1fr)] border-l bg-background shadow-2xl outline-none animate-in slide-in-from-right duration-200 ${
							sidebarCollapsed
								? 'left-0 md:left-[4.5rem]'
								: 'left-0 md:left-[13rem]'
						}`}
						ref={panelRef}
						role="dialog"
						tabIndex={-1}
						onKeyDown={(event) => {
							if (event.key === 'Escape') {
								event.preventDefault();
								event.stopPropagation();
							}
						}}
					>
						<header className="border-b px-6 py-4">
							<h2 className="text-xl font-semibold" id="admin-editor-drawer-title">
								{editor.title}
							</h2>

							{editor.description && (
								<p
									className="mt-1 text-sm text-muted-foreground"
									id="admin-editor-drawer-description"
								>
									{editor.description}
								</p>
							)}
						</header>

						<div className="min-h-0 min-w-0 overflow-hidden">
							{editor.content}
						</div>
					</section>
				</>
			)}
		</AdminEditorDrawerContext.Provider>
	);
}

export function useAdminEditorDrawer() {
	const context = useContext(AdminEditorDrawerContext);

	if (!context) {
		throw new Error('useAdminEditorDrawer must be used inside AdminEditorDrawerProvider');
	}

	return context;
}

