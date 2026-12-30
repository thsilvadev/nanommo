/** The frame, the table and the notes shared by every chart of the Guide. */
export const GUIDE_CARD_STYLES = `
  :host { display: block; padding: 1rem 1.2rem 1.1rem; border: 1px solid #766044; border-radius: .4rem; background: linear-gradient(180deg, #2a2018, #1b1510); }
  h2 { margin: 0 0 .8rem; color: #f4d69b; font: 1.4rem Georgia, serif; }
  .lead { margin: 0 0 1rem; font-size: 1rem; line-height: 1.5; }
  .scroll { overflow-x: auto; }
  table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 3px; text-align: center; font-variant-numeric: tabular-nums; }
  caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  th { padding: .35rem .3rem; font-weight: 400; color: #e7dbc4; }
  tbody th { text-align: left; white-space: nowrap; }
  ul { display: grid; gap: .35rem; margin: .9rem 0 0; padding: 0; list-style: none; font-size: .95rem; line-height: 1.4; }
  li { display: flex; align-items: center; gap: .55rem; }
  li img, li b { width: 1.5rem; text-align: center; flex: none; }
`;
