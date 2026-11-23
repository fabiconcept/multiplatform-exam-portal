import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Letter for a 0-based option index: 0 -> "A", 4 -> "E", … */
export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}
