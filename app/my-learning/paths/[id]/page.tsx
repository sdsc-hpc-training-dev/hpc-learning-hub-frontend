import MyLearningView from "@/features/my-learning/MyLearningView";

export default async function PersonalPathPage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <MyLearningView pathId={id} />;
}
