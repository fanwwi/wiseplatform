import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateStudentDto } from '../../modules/students/dto/create-student.dto';
import { UpdateStudentDto } from '../../modules/students/dto/update-student.dto';
import { normalizePhoneInput } from './phone.util';

describe('Phone normalization & parentPhone DTO validation', () => {
  it('strips invisible bidi/zero-width markers and normalizes unicode dashes/spaces copied from WhatsApp/iOS/Telegram', () => {
    expect(normalizePhoneInput('\u202A+996 555 123 456\u202C', null)).toBe(
      '+996 555 123 456',
    );
    expect(normalizePhoneInput('+7\u00A0(701)\u202F123\u201145\u201367', null)).toBe(
      '+7 (701) 123-45-67',
    );
    expect(normalizePhoneInput('\u200B\uFEFF   \u00A0  ', null)).toBeNull();
    expect(normalizePhoneInput('\u200B   ', undefined)).toBeUndefined();
  });

  it('accepts WhatsApp/iOS copied parentPhone, long formatted international numbers, and whitespace-only clears in UpdateStudentDto', async () => {
    const validSamples = [
      '\u202A+996 555 123 456\u202C',
      '+996\u00A0(555)\u00A0123–45—67',
      '+44 (020) 7946 - 0958 - 12',
      '0555123456',
      '   ',
      '',
      null,
    ];

    for (const sample of validSamples) {
      const dto = plainToInstance(UpdateStudentDto, { parentPhone: sample });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    }

    const clearedDto = plainToInstance(UpdateStudentDto, { parentPhone: '   \u00A0 ' });
    expect(clearedDto.parentPhone).toBeNull();
  });

  it('accepts copied parentPhone and whitespace-only optional parentPhone in CreateStudentDto', async () => {
    const dto = plainToInstance(CreateStudentDto, {
      email: 'student@wise.edu',
      parentPhone: '\u202A+996\u00A0700\u00A0111\u2011222\u202C',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.parentPhone).toBe('+996 700 111-222');

    const emptyDto = plainToInstance(CreateStudentDto, {
      email: 'student2@wise.edu',
      parentPhone: '   ',
    });
    expect(await validate(emptyDto)).toHaveLength(0);
    expect(emptyDto.parentPhone).toBeUndefined();
  });

  it('still rejects genuinely invalid parentPhone values (too few digits or letters)', async () => {
    for (const invalid of ['12345', '-------', 'abc1234567']) {
      const dto = plainToInstance(UpdateStudentDto, { parentPhone: invalid });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('parentPhone');
    }
  });
});
