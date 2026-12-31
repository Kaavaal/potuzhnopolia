// Windows larger than 1600x900 in landscape: everything grows evenly (design-spec.md section 3).
export const zoomOf = (width: number, height: number) => Math.max(1, Math.min(1.35, width / 1600, height / 900));
