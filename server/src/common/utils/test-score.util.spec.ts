import { BadRequestException } from '@nestjs/common';
import { TestType } from '@prisma/client';
import { validateStandardizedTestScore } from './test-score.util';

describe('validateStandardizedTestScore', () => {
  it('accepts valid scores across SAT, ACT, IELTS, TOEFL, AP, IB, and Duolingo', () => {
    expect(() => validateStandardizedTestScore(TestType.SAT, '1520')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.ACT, '35')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.IELTS, '7.5')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.TOEFL, '114')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.AP, '5 / 5')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.IB, '43')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.DUOLINGO, '145')).not.toThrow();
    expect(() => validateStandardizedTestScore(TestType.OTHER, 'Gold Medal')).not.toThrow();
  });

  it('rejects out-of-range or malformed exam scores', () => {
    expect(() => validateStandardizedTestScore(TestType.SAT, '1700')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.SAT, '350')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.ACT, '40')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.IELTS, '7.3')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.IELTS, '9.5')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.TOEFL, '125')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.AP, '6')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.IB, '46')).toThrow(BadRequestException);
    expect(() => validateStandardizedTestScore(TestType.DUOLINGO, '175')).toThrow(BadRequestException);
  });
});
