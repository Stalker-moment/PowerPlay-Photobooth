type CamBrandProps = { inverse?: boolean; tagline?: boolean; className?: string };

export default function CamBrand({ inverse = false, tagline = false, className = '' }: CamBrandProps) {
  return <span className={`cam-brand ${className}`}>
    <img src={`/brand/cam-lockup-${inverse ? 'white' : 'ink'}.svg`} width={165} height={40} alt="CAM." />
    {tagline && <span className="cam-brand-tagline">Capture at moment</span>}
  </span>;
}
