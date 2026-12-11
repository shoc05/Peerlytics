// Classes such as 1IT or 4EE (docs/db-schema.md). A student is in one class at most; a lecturer
// can be in many. A course (module) belongs to a class, and everyone in the class sees it.

export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE classes (
      id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name           text NOT NULL CHECK (name ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
      college_ref    text CHECK (char_length(college_ref) BETWEEN 1 AND 128),
      owner_id       text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      join_code      text NOT NULL UNIQUE CHECK (join_code ~ '^[A-HJKMNP-Z2-9]{8}$'),
      lecturer_code  text NOT NULL UNIQUE CHECK (lecturer_code ~ '^[A-HJKMNP-Z2-9]{8}$'),
      join_enabled   boolean NOT NULL DEFAULT true,
      created_at     timestamptz NOT NULL DEFAULT now(),
      updated_at     timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT classes_codes_differ_check CHECK (join_code <> lecturer_code)
    );
    -- One 1IT per college; without a college, one per lecturer.
    CREATE UNIQUE INDEX classes_scope_name_key ON classes (COALESCE('c:' || college_ref, 'u:' || owner_id), name);
    CREATE INDEX classes_owner_idx ON classes (owner_id);

    CREATE TABLE class_members (
      class_id    uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_role  text NOT NULL CHECK (class_role IN ('lecturer', 'student')),
      joined_at   timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (class_id, user_id)
    );
    CREATE INDEX class_members_user_idx ON class_members (user_id);
    -- A student is in one class only.
    CREATE UNIQUE INDEX class_members_one_class_per_student ON class_members (user_id) WHERE class_role = 'student';

    ALTER TABLE courses ADD COLUMN class_id uuid REFERENCES classes(id) ON DELETE RESTRICT;
    CREATE INDEX courses_class_idx ON courses (class_id);
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    ALTER TABLE courses DROP COLUMN class_id;
    DROP TABLE class_members;
    DROP TABLE classes;
  `);
};
