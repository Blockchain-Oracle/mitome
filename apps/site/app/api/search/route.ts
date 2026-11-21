import { createFromSource } from "fumadocs-core/search/server"
import { source } from "@/lib/source"

// Static search: the index is built once at export and downloaded on the first search.
export const revalidate = false
export const { staticGET: GET } = createFromSource(source)
