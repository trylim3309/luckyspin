import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const agents = await prisma.adminUser.findMany({
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
    },
  });

  console.log('All AdminUsers in database:');
  agents.forEach((a) => {
    console.log(`  ID: ${a.id}`);
    console.log(`    Name: ${a.name}`);
    console.log(`    Username: ${a.username}`);
    console.log(`    Role: ${a.role}`);
    console.log();
  });
}

main()
  .catch((e) => {
    console.error('Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
