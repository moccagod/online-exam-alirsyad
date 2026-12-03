import { BadRequestException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';
import * as XLSX from 'xlsx';
import { UsersService } from './users.service';

const workbookWithUsers = (rows: Record<string, string>[]) => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Template');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

describe('UsersService.bulkUploadUsers', () => {
  const actor = '5d6e776d-cd9e-4e33-9b23-706963d6f852';

  it('resolves a class code to its name without sending it to the UUID class_id column', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    const usersQuery = {
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockResolvedValue({ data: [], error: null }),
      insert,
    };
    const classesQuery = {
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      is: jest.fn().mockResolvedValue({ data: [{ id: '12AK', name: '12 Akuntansi' }], error: null }),
    };
    const supabase = {
      from: jest.fn((table: string) => table === 'classes' ? classesQuery : usersQuery),
    } as unknown as SupabaseClient;
    const service = new UsersService(supabase);

    await service.bulkUploadUsers(workbookWithUsers([{
      userid: '001234', name: 'Contoh Siswa', role: 'SISWA', class_id: '12AK',
    }]), actor);

    expect(insert).toHaveBeenCalledWith([expect.objectContaining({
      userid: '001234', class_id: null, class_name: '12 Akuntansi', created_by: actor,
    })]);
  });

  it('uses a short class code when the class name exceeds the users column limit', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    const supabase = {
      from: jest.fn((table: string) => table === 'classes'
        ? { select: () => ({ in: () => ({ is: async () => ({
          data: [{ id: '12TKJ1', name: '12 Teknik Jaringan Komputer 1' }], error: null,
        }) }) }) }
        : { select: () => ({ in: async () => ({ data: [], error: null }) }), insert }),
    } as unknown as SupabaseClient;

    await new UsersService(supabase).bulkUploadUsers(workbookWithUsers([{
      userid: '001235', name: 'Contoh Siswa TKJ', role: 'SISWA', class_id: '12TKJ1',
    }]), actor);

    expect(insert).toHaveBeenCalledWith([expect.objectContaining({
      class_id: null, class_name: '12TKJ1',
    })]);
  });

  it('skips existing userids when the same workbook is uploaded again', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    const supabase = {
      from: jest.fn(() => ({
        select: () => ({ in: async () => ({ data: [{ userid: '001234' }], error: null }) }),
        insert,
      })),
    } as unknown as SupabaseClient;

    const result = await new UsersService(supabase).bulkUploadUsers(workbookWithUsers([{
      userid: '001234', name: 'Sudah Ada', role: 'SISWA',
    }, {
      userid: '001235', name: 'Pengguna Baru', role: 'SISWA', password: 'tesrahasia',
    }]), actor);

    expect(result).toMatchObject({ count: 1, skippedExisting: 1 });
    expect(insert).toHaveBeenCalledWith([expect.objectContaining({ userid: '001235' })]);
    expect(bcrypt.compareSync('tesrahasia', insert.mock.calls[0][0][0].password)).toBe(true);
  });

  it('returns a validation error for a duplicate userid from the database', async () => {
    const insert = jest.fn().mockResolvedValue({
      error: { code: '23505', message: 'duplicate key value violates unique constraint "UQ_users_userid"' },
    });
    const supabase = { from: jest.fn(() => ({
      select: () => ({ in: async () => ({ data: [], error: null }) }), insert,
    })) } as unknown as SupabaseClient;
    const service = new UsersService(supabase);

    await expect(service.bulkUploadUsers(workbookWithUsers([{
      userid: '123456', name: 'Contoh Siswa', role: 'SISWA',
    }]), actor)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns a validation error for an unreadable workbook', async () => {
    const service = new UsersService({} as SupabaseClient);
    await expect(service.bulkUploadUsers(Buffer.from('not an Excel workbook'), actor))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
