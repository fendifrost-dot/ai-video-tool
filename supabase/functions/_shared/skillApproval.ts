// Who may approve a deviation. The requester never approves their own request.
// Fendi's signed-in app session may approve. A designated approver agent may
// approve only with his exact words and the time he said them. The list of
// agents is a setting he edits. It is not a name written into this file.

export type ApprovalActor =
  { kind: "user"; id: string } | { kind: "agent"; id: string; label: string };

export function planOverrideApprove(input: {
  requesterId: string;
  actor: ApprovalActor;
  designatedApproverIds: readonly string[];
  fendiWords: string | null;
  instructedAt: string | null;
}): { ok: true; approverId: string; display: string } | { ok: false; error: string } {
  if (input.actor.id === input.requesterId) {
    return { ok: false, error: "The identity that requested this deviation cannot approve it." };
  }
  if (input.actor.kind === "agent") {
    if (!input.designatedApproverIds.includes(input.actor.id)) {
      return {
        ok: false,
        error: "This agent is not a designated approver. Fendi chooses approvers in the app.",
      };
    }
    const words = input.fendiWords?.trim() ?? "";
    if (words.length === 0)
      return { ok: false, error: "An approver agent has to include Fendi's exact words." };
    if (!input.instructedAt || input.instructedAt.trim().length === 0) {
      return {
        ok: false,
        error: "An approver agent has to include the time Fendi gave that instruction.",
      };
    }
    return {
      ok: true,
      approverId: input.actor.id,
      display: `Approved by ${input.actor.label} on Fendi's instruction: "${words}"`,
    };
  }
  return { ok: true, approverId: input.actor.id, display: "Approved by Fendi in the app." };
}
