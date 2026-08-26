import EditorialCreatePage from '#post-types/shared/editorial/admin/CreatePage.jsx';
import manifest from '../manifest.js';

export default function TravelCreatePage(props) {
	return <EditorialCreatePage {...props} manifest={manifest} />;
}
