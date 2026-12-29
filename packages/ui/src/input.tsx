import * as React from "react"

import { cn } from "./cn"

/** 16px di layar kecil, supaya iPhone tidak memperbesar halaman saat diketuk. */
const isian = "rounded-lg border bg-white px-3 text-base placeholder:text-muted lg:text-sm"

const Input = ({ className, ...props }: React.ComponentProps<"input">) => <input data-slot="input" className={cn(isian, "h-10 w-full min-w-0 lg:h-9", className)} {...props} />

export { Input, isian }
