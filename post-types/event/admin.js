import { CalendarDays } from 'lucide-react';

import EventCreatePage from './admin/CreatePage.jsx';
import manifest from './manifest.js';
import * as editorialEditor from '#post-types/shared/editorial/admin/editorAdapter.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: EventCreatePage,
		MainFields: null,
		SidebarFields: null,
		editor: editorialEditor,
		icon: CalendarDays,
	}),
	manifest,
});
