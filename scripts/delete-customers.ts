import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const agentName = 'pichh';
  const startDate = new Date('2026-10-14T00:00:00.000Z');
  const endDate = new Date('2026-10-16T23:59:59.999Z');

  // Find the agent
  const agent = await prisma.adminUser.findFirst({
    where: { name: agentName },
  });

  if (!agent) {
    console.log(`Agent "${agentName}" not found.`);
    return;
  }

  console.log(`Found agent: ${agent.name} (ID: ${agent.id})`);

  // Find customers to delete
  const customersToDelete = await prisma.customer.findMany({
    where: {
      agentId: agent.id,
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    },
    select: {
      id: true,
      name: true,
      createdAt: true,
    },
  });

  console.log(`\nFound ${customersToDelete.length} customers to delete:`);
  customersToDelete.forEach((c) => {
    console.log(`  - ${c.name} (${c.id}) - created: ${c.createdAt.toISOString()}`);
  });

  if (customersToDelete.length === 0) {
    console.log('\nNo customers to delete.');
    return;
  }

  // Confirm deletion
  const customerIds = customersToDelete.map((c) => c.id);

  console.log(`\nDeleting ${customerIds.length} customers...`);

  const result = await prisma.customer.deleteMany({
    where: {
      id: { in: customerIds },
    },
  });

  console.log(`\n✅ Successfully deleted ${result.count} customers.`);
}

main()
  .catch((e) => {
    console.error('Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
