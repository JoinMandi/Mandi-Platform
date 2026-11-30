import { notFound } from "next/navigation";
import { articleQuestionId } from "@/lib/domain/results";
import ArticlePlaceholder from "@/components/results/ArticlePlaceholder";

/**
 * One article per symptom, linked from her three hardest areas on /roadmap.
 * Until the articles are written, each shows a placeholder in her language.
 */
export default function ArticlePage({ params }: { params: { slug: string } }) {
  const questionId = articleQuestionId(params.slug);
  if (questionId === null) notFound();
  return <ArticlePlaceholder questionId={questionId} />;
}
