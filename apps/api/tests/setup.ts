afterAll(async () => {
  try {
    const { prisma } = await import("../src/lib/prisma");
    await prisma.$disconnect();
  } catch {
    // ignore if prisma helper not used in a given test
  }
});
process.env.MOCK_LWA = "1";
