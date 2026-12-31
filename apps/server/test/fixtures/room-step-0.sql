PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE schema_steps (step INTEGER PRIMARY KEY);
INSERT INTO schema_steps VALUES(0);
CREATE TABLE room (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      game_id       TEXT NOT NULL,
      mode          TEXT NOT NULL CHECK (mode IN ('long', 'short')),
      status        TEXT NOT NULL CHECK (status IN ('gathering', 'active', 'finished')),
      host          INTEGER NOT NULL CHECK (host BETWEEN 0 AND 3),
      version       INTEGER NOT NULL CHECK (version >= 0),
      rules_version INTEGER NOT NULL,
      state         TEXT,
      deadline_at   INTEGER,
      created_at    TEXT NOT NULL,
      started_at    TEXT,
      finished_at   TEXT,
      CHECK ((status = 'gathering') = (state IS NULL)),
      CHECK ((status = 'gathering') = (started_at IS NULL)),
      CHECK ((status = 'finished') = (finished_at IS NOT NULL)),
      CHECK (deadline_at IS NULL OR status = 'active')
    );
INSERT INTO room VALUES(1,'11111111-2222-4333-8444-555555555555','short','active',0,51,1,'{"mode":"short","status":"active","round":3,"turn":0,"phase":"roll","dice":[1,1],"seats":[{"id":0,"kind":"human","bot":null,"name":"Магнат","piece":"varenyk","cash":11750000,"position":11,"inJail":false,"bankrupt":false,"lastOffer":null,"place":null},{"id":1,"kind":"bot","bot":"cautious","name":"Копійка","piece":"melon","cash":12200000,"position":9,"inJail":false,"bankrupt":false,"lastOffer":null,"place":null},{"id":2,"kind":"bot","bot":"steady","name":"Бублик","piece":"mug","cash":13000000,"position":15,"inJail":false,"bankrupt":false,"lastOffer":null,"place":null},{"id":3,"kind":"bot","bot":"bold","name":"Деруник","piece":"corn","cash":12200000,"position":5,"inJail":false,"bankrupt":false,"lastOffer":null,"place":null}],"deeds":{"3":{"owner":3,"floors":0},"5":{"owner":3,"floors":0},"6":{"owner":0,"floors":0},"8":{"owner":0,"floors":0},"9":{"owner":1,"floors":0},"11":{"owner":0,"floors":0},"15":{"owner":2,"floors":0},"18":{"owner":2,"floors":0},"19":{"owner":2,"floors":0},"23":{"owner":0,"floors":0},"24":{"owner":0,"floors":0},"26":{"owner":1,"floors":0},"27":{"owner":1,"floors":0},"31":{"owner":3,"floors":0},"32":{"owner":3,"floors":0}},"auction":null,"trade":null,"result":null}',NULL,'2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z',NULL);
CREATE TABLE seats (
      seat       INTEGER PRIMARY KEY CHECK (seat BETWEEN 0 AND 3),
      token_hash TEXT NOT NULL,
      name       TEXT NOT NULL,
      piece      TEXT NOT NULL UNIQUE CHECK (piece IN ('varenyk', 'melon', 'mug', 'corn')),
      away       INTEGER NOT NULL DEFAULT 0 CHECK (away IN (0, 1))
    );
INSERT INTO seats VALUES(0,'66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0','Магнат','varenyk',0);
CREATE TABLE batches (
      version INTEGER PRIMARY KEY CHECK (version >= 1),
      events  TEXT NOT NULL
    );
INSERT INTO batches VALUES(3,'[{"type":"rolled","seat":0,"dice":[4,2]},{"type":"moved","seat":0,"from":0,"to":6},{"type":"purchaseOffered","seat":0,"space":6,"price":1000000}]');
INSERT INTO batches VALUES(17,'[{"type":"deedBought","seat":0,"space":6,"price":1000000},{"type":"turnStarted","seat":1,"round":1},{"type":"rolled","seat":1,"dice":[3,1]},{"type":"moved","seat":1,"from":0,"to":4},{"type":"taxPaid","seat":1,"space":4,"amount":1500000},{"type":"turnStarted","seat":2,"round":1},{"type":"rolled","seat":2,"dice":[6,2]},{"type":"moved","seat":2,"from":0,"to":8},{"type":"purchaseOffered","seat":2,"space":8,"price":1100000},{"type":"purchaseDeclined","seat":2,"space":8},{"type":"auctionStarted","space":8,"in":[3,0,1,2]},{"type":"bidAsked","seat":3},{"type":"bidPlaced","seat":3,"space":8,"amount":550000},{"type":"bidAsked","seat":0}]');
INSERT INTO batches VALUES(31,'[{"type":"bidPlaced","seat":0,"space":8,"amount":750000},{"type":"bidAsked","seat":1},{"type":"bidPassed","seat":1,"space":8,"reason":"choice"},{"type":"bidAsked","seat":2},{"type":"bidPassed","seat":2,"space":8,"reason":"choice"},{"type":"bidAsked","seat":3},{"type":"bidPassed","seat":3,"space":8,"reason":"choice"},{"type":"auctionWon","seat":0,"space":8,"amount":750000},{"type":"turnStarted","seat":3,"round":1},{"type":"rolled","seat":3,"dice":[1,2]},{"type":"moved","seat":3,"from":0,"to":3},{"type":"purchaseOffered","seat":3,"space":3,"price":800000},{"type":"deedBought","seat":3,"space":3,"price":800000},{"type":"turnStarted","seat":0,"round":2}]');
INSERT INTO batches VALUES(34,'[{"type":"rolled","seat":0,"dice":[2,3]},{"type":"moved","seat":0,"from":6,"to":11},{"type":"purchaseOffered","seat":0,"space":11,"price":1500000}]');
INSERT INTO batches VALUES(51,'[{"type":"deedBought","seat":0,"space":11,"price":1500000},{"type":"turnStarted","seat":1,"round":2},{"type":"rolled","seat":1,"dice":[3,2]},{"type":"moved","seat":1,"from":4,"to":9},{"type":"purchaseOffered","seat":1,"space":9,"price":1300000},{"type":"deedBought","seat":1,"space":9,"price":1300000},{"type":"turnStarted","seat":2,"round":2},{"type":"rolled","seat":2,"dice":[1,6]},{"type":"moved","seat":2,"from":8,"to":15},{"type":"purchaseOffered","seat":2,"space":15,"price":2000000},{"type":"deedBought","seat":2,"space":15,"price":2000000},{"type":"turnStarted","seat":3,"round":2},{"type":"rolled","seat":3,"dice":[1,1]},{"type":"moved","seat":3,"from":3,"to":5},{"type":"purchaseOffered","seat":3,"space":5,"price":2000000},{"type":"deedBought","seat":3,"space":5,"price":2000000},{"type":"turnStarted","seat":0,"round":3}]');
COMMIT;
