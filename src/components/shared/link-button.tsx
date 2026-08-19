import Link from "next/link";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

type ButtonProps = ComponentProps<typeof Button>;

/** Button estilizado que navega con next/link (Base UI necesita nativeButton=false para esto). */
export function LinkButton({
  href,
  children,
  ...props
}: Omit<ButtonProps, "render"> & { href: string }) {
  return (
    <Button nativeButton={false} render={<Link href={href} />} {...props}>
      {children}
    </Button>
  );
}
