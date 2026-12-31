// Windows larger than 1600x900 in landscape, where the rail stands: everything grows evenly (design-spec.md section 3).
export const zoomOf = (width: number, height: number) =>
  width / height < 1.15 ? 1 : Math.max(1, Math.min(1.35, width / 1600, height / 900));
