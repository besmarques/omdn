import { Link } from 'react-router';

export default function SiteHeader() {
	return (
		<header>
			<nav aria-label="Main navigation">
				<Link to="/">Home</Link>{' '}
				<Link to="/recipes">Receitas</Link>{' '}
				<Link to="/articles">Artigos</Link>
			</nav>
		</header>
	);
}
