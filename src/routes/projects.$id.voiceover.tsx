import { createFileRoute } from "@tanstack/react-router";
import VoiceoverPage from "@/pages/VoiceoverPage";

function VoiceoverRoute() {
  const { id } = Route.useParams();
  return <VoiceoverPage projectId={id} />;
}

/** Voiceovers and sound effects, made with ElevenLabs. */
export const Route = createFileRoute("/projects/$id/voiceover")({
  component: VoiceoverRoute,
});
