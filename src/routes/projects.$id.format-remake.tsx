import { createFileRoute } from "@tanstack/react-router";
import FormatRemakePage from "@/pages/FormatRemakePage";

function FormatRemakeRoute() {
  const { id } = Route.useParams();
  return <FormatRemakePage projectId={id} />;
}

/** Format Remake: a reference reel's structure, rewritten as his shot list. Does not call Scenario. */
export const Route = createFileRoute("/projects/$id/format-remake")({
  component: FormatRemakeRoute,
});
