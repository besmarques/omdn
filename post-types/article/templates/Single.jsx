import { parseArticleSource } from '#post-types/article/schema.js';
import PostMediaDisplay from '#content/posts/PostMediaDisplay';

export default function ArticleTemplate({ content, media }) {
	const article = parseArticleSource(content);
	return (
		<article>
			<h1>{article.title}</h1>
			<PostMediaDisplay media={media} />
			{article.descriptionHtml ? <div dangerouslySetInnerHTML={{ __html: article.descriptionHtml }} /> : <p>{article.description}</p>}
		</article>
	);
}
