-- Indexes for links that are searched when history is shown or a question is deleted.
create index revision_history_revision on revision_history (revision_id);
create index daily_activity_question on daily_activity (question_id);
