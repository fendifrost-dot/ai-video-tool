import { createFileRoute } from "@tanstack/react-router";
import ApprovedMethodsPage from "@/pages/ApprovedMethodsPage";

function MethodsRoute() {
  const { id } = Route.useParams();
  return <ApprovedMethodsPage projectId={id} />;
}

/** Pinned skills and the rule that a task follows its skill unless a shot logs an override. */
export const Route = createFileRoute("/projects/$id/methods")({
  component: MethodsRoute,
});
