import { createFileRoute } from "@tanstack/react-router";
import ShotMatchPage from "@/pages/ShotMatchPage";

function ShotMatchRoute() {
  const { id } = Route.useParams();
  return <ShotMatchPage key={id} projectId={id} />;
}

export const Route = createFileRoute("/projects/$id/match")({
  component: ShotMatchRoute,
});
