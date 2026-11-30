import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';

const PatchLeadSchema = z.object({
  lead_status: z.enum([
    'New',
    'To Contact',
    'Contacted',
    'Follow-up',
    'Interested',
    'Not Interested',
    'Converted',
    'Archived',
  ]),
});

const AddNoteSchema = z.object({
  content: z.string().min(1).max(2000),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const details = await repo.getLeadDetails(id);
  if (!details.lead) {
    return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
  }
  return NextResponse.json(details);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = PatchLeadSchema.parse(body);
    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const lead = await repo.updateLead(id, { lead_status: parsed.lead_status });
    if (!lead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
    }
    return NextResponse.json({ lead });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid status update' },
      { status: 400 }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = AddNoteSchema.parse(body);
    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const note = await repo.addLeadNote(id, parsed.content.trim());
    return NextResponse.json({ note }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save note' },
      { status: 400 }
    );
  }
}
