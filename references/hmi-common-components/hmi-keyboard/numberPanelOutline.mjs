// Outline the union of two touching rectangles, leaving the shared edge open.
export function numberPanelOutline(input, panel, placement, radius = 0) {
  const b=panel,side=placement.split('-')[0];
  const a=(side==='bottom' || side==='top') && input.right-input.left < panel.right-panel.left
    ? {top:input.top,bottom:input.bottom,left:Math.min(input.left,panel.left),right:Math.max(input.right,panel.right)} : input;
  let points;
  if(side==='right') points=[[a.left,a.top],[b.left,a.top],[b.left,b.top],[b.right,b.top],[b.right,b.bottom],[b.left,b.bottom],[b.left,a.bottom],[a.left,a.bottom]];
  else if(side==='left') points=[[a.right,a.top],[b.right,a.top],[b.right,b.top],[b.left,b.top],[b.left,b.bottom],[b.right,b.bottom],[b.right,a.bottom],[a.right,a.bottom]];
  else if(side==='bottom') points=[[a.left,a.top],[a.right,a.top],[a.right,b.top],[b.right,b.top],[b.right,b.bottom],[b.left,b.bottom],[b.left,b.top],[a.left,b.top]];
  else points=[[a.left,a.bottom],[a.right,a.bottom],[a.right,b.bottom],[b.right,b.bottom],[b.right,b.top],[b.left,b.top],[b.left,b.bottom],[a.left,b.bottom]];
  // Layout measurements can differ by fractions of a pixel at a shared edge.
  // Snap those edges before removing duplicate/collinear corners.
  points=points.map(([x,y])=>[
    Math.abs(x-b.left)<1 ? b.left : Math.abs(x-b.right)<1 ? b.right : x,
    Math.abs(y-b.top)<1 ? b.top : Math.abs(y-b.bottom)<1 ? b.bottom : y,
  ]);
  if(radius>0) {
    points=points.filter((point,index)=>{const previous=points[(index+points.length-1)%points.length];return point[0]!==previous[0] || point[1]!==previous[1];});
    points=points.filter((point,index)=>{const previous=points[(index+points.length-1)%points.length],next=points[(index+1)%points.length];return (point[0]-previous[0])*(next[1]-point[1]) !== (point[1]-previous[1])*(next[0]-point[0]);});
    const corners=points.map(([x,y],index)=>{
      const previous=points[(index+points.length-1)%points.length],next=points[(index+1)%points.length];
      const before=Math.hypot(previous[0]-x,previous[1]-y),after=Math.hypot(next[0]-x,next[1]-y);
      const r=Math.min(radius,before/2,after/2);
      return {x,y,start:[x+(previous[0]-x)*r/before,y+(previous[1]-y)*r/before],end:[x+(next[0]-x)*r/after,y+(next[1]-y)*r/after]};
    });
    return `M${corners[0].start.join(',')}`+corners.map((corner,index)=>`${index ? `L${corner.start.join(',')}` : ''}Q${corner.x},${corner.y} ${corner.end.join(',')}`).join('')+'Z';
  }
  return `M${points.map(([x,y])=>`${x},${y}`).join('L')}Z`;
}

// Even-odd holes preserve the actual input and keypad while filling their width gap.
export function numberPanelFill(input, panel, placement, radius = 0) {
  const side=placement.split('-')[0];
  if((side!=='bottom' && side!=='top') || input.right-input.left >= panel.right-panel.left)return '';
  const rectangle=rect=>`M${rect.left},${rect.top}H${rect.right}V${rect.bottom}H${rect.left}Z`;
  // Overlap the seam by one pixel so SVG antialiasing cannot expose the page below.
  const panelHole={left:panel.left,right:panel.right,top:panel.top+(side==='bottom' ? 1 : 0),bottom:panel.bottom-(side==='top' ? 1 : 0)};
  return numberPanelOutline(input,panel,placement,radius)+rectangle(input)+rectangle(panelHole);
}
