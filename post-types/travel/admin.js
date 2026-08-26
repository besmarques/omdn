import { Plane } from 'lucide-react';

import TravelCreatePage from './admin/CreatePage.jsx';
import manifest from './manifest.js';
import * as editorialEditor from '#post-types/shared/editorial/admin/editorAdapter.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: TravelCreatePage,
		MainFields: null,
		SidebarFields: null,
		editor: editorialEditor,
		icon: Plane,
	}),
	manifest,
});
