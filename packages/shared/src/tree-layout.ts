export interface SkillGate { skillId: string; rank: number }
/** Everything a skill asks for: its parent in the tree first, then `alsoRequires`. */
export const skillGates = (skill: { prerequisite?: SkillGate | null; alsoRequires?: SkillGate[] }): SkillGate[] =>
  [...(skill.prerequisite ? [skill.prerequisite] : []), ...(skill.alsoRequires ?? [])];

/** Where each skill of a tree sits: `x` in icon columns around the root (0), `row` the depth under it. */
export interface TreeLayout {
  nodes: Array<{ id: string; x: number; row: number }>;
  /** One line per gate; `rank` is what `from` needs. */
  edges: Array<{ from: string; to: string; rank: number }>;
}

/**
 * Layout derived from the prerequisites alone. Siblings get equal slots (the width of the widest branch among them), so
 * they and their subtrees mirror each other around their parent; with an odd number of siblings the deepest branch
 * takes the middle and hangs straight down.
 */
export function treeLayout(skills: ReadonlyArray<{ id: string; prerequisite?: SkillGate | null; alsoRequires?: SkillGate[] }>): TreeLayout {
  const ids = new Set(skills.map(skill => skill.id));
  const parentOf = (skill: (typeof skills)[number]) => skill.prerequisite && ids.has(skill.prerequisite.skillId) ? skill.prerequisite.skillId : null;
  const children = (id: string | null): string[] => skills.filter(skill => parentOf(skill) === id).map(skill => skill.id);
  const depth = (id: string): number => 1 + Math.max(0, ...children(id).map(depth));
  const slot = (ids: string[]): number => Math.max(1, ...ids.map(width));
  const width = (id: string): number => { const below = children(id); return below.length ? below.length * slot(below) : 1; };
  const nodes: TreeLayout['nodes'] = [];
  const place = (siblings: string[], centre: number, row: number): void => {
    const order = [...siblings];
    if (order.length > 2 && order.length % 2) {
      const deepest = order.reduce((best, id) => depth(id) > depth(best) ? id : best);
      order.splice(order.indexOf(deepest), 1);
      order.splice(Math.floor(siblings.length / 2), 0, deepest);
    }
    const each = slot(order);
    order.forEach((id, index) => {
      const x = centre + (index - (order.length - 1) / 2) * each;
      nodes.push({ id, x, row });
      place(children(id), x, row + 1);
    });
  };
  place(children(null), 0, 0);
  const edges = skills.flatMap(skill => skillGates(skill).filter(gate => ids.has(gate.skillId)).map(gate => ({ from: gate.skillId, to: skill.id, rank: Number(gate.rank) })));
  return { nodes, edges };
}
