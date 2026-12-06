// 0-10 pain scale: a face icon and plain words for each score.
import { Smiley, SmileyBlank, SmileyMeh, SmileyNervous, SmileySad, SmileyXEyes, type IconProps } from "@phosphor-icons/react";

/** Face icon for a pain score. */
export function PainFace({ pain, ...props }: { pain: number } & IconProps) {
  if (pain <= 1) return <Smiley {...props} />;
  if (pain <= 3) return <SmileyBlank {...props} />;
  if (pain <= 5) return <SmileyMeh {...props} />;
  if (pain <= 7) return <SmileySad {...props} />;
  if (pain <= 9) return <SmileyNervous {...props} />;
  return <SmileyXEyes {...props} />;
}

export function painWords(n: number): string {
  if (n === 0) return "No pain";
  if (n <= 3) return "A little pain";
  if (n <= 5) return "Some pain";
  if (n <= 7) return "A lot of pain";
  if (n <= 9) return "Very bad pain";
  return "Worst pain possible";
}
