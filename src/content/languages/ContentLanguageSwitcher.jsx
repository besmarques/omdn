export default function ContentLanguageSwitcher({ currentLocale, items = [] }) {
	if (items.length <= 1) return null;

	return (
		<nav aria-label="Content languages" className="mx-auto flex max-w-5xl flex-wrap gap-2 px-6 pt-4">
			{items.map((item) => (
				<a
					aria-current={item.locale === currentLocale ? 'page' : undefined}
					className="rounded-md border px-2 py-1 text-sm"
					href={item.href}
					key={item.locale}
					hrefLang={item.locale}
				>
					{item.nativeName ?? item.label ?? item.locale}
				</a>
			))}
		</nav>
	);
}
