import "express";
declare global {
  namespace Express {
    interface Request {
      actor: any;
      gym: any;
      membership: any;
    }
  }
}
