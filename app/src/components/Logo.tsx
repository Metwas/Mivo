export function LogoMark(props: { size?: number; class?: string }) {
  const size = () => props.size ?? 34;

  return (
    <span
      class={`logo-mark ${props.class ?? ""}`}
      style={{ width: `${size()}px`, height: `${size()}px` }}
      aria-hidden="true"
    >
      <img src="/logo.png" alt="" width={size()} height={size()} draggable={false} />
    </span>
  );
}

export function Logo() {
  return (
    <div class="logo" aria-label="Mivo">
      <LogoMark size={34} />
      <div class="logo-type">
        <span class="logo-word">
          mivo<span class="logo-dot">.</span>
        </span>
      </div>
    </div>
  );
}
