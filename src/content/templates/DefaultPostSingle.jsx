import PostMediaDisplay from '#content/posts/PostMediaDisplay';

export default function DefaultPostSingle({ content, media }) {
	return (
		<article>
			<h1>{content.title}</h1>
			<PostMediaDisplay media={media} />
			{content.descriptionHtml ? <div dangerouslySetInnerHTML={{ __html: content.descriptionHtml }} /> : <p>{content.description}</p>}
		</article>
	);
}
