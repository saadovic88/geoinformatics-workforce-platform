/** The peer exception is limited to the two named leaders, never self-assignment. */
export function isLeadershipTaskPeer(actorEmail: string, assigneeEmail: string) {
  const actor = actorEmail.trim().toLowerCase(), target = assigneeEmail.trim().toLowerCase();
  return (actor === 'badr.ibrahim@geoinformatics.com' && target === 'amr.soghayar@geoinformatics.com')
    || (actor === 'amr.soghayar@geoinformatics.com' && target === 'badr.ibrahim@geoinformatics.com');
}
