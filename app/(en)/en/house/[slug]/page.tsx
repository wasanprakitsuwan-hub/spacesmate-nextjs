import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import ProjectPageBody from '@/components/project/ProjectPageBody'
import { buildProjectMetadata, loadProject, loadProjectPages } from '@/lib/project-pages'

interface Props { params: { slug: string } }

export const revalidate = 3600
export const dynamicParams = true

export async function generateStaticParams() {
  const pages = await loadProjectPages()
  return pages.filter(p => p.kind === 'house' && p.indexable).map(p => ({ slug: p.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return buildProjectMetadata(await loadProject(params.slug, 'house'), 'en')
}

export default async function HouseProjectPageEn({ params }: Props) {
  const view = await loadProject(params.slug, 'house')
  if (!view) notFound()
  return <ProjectPageBody view={view} locale="en" />
}
