package com.code.acklet.tool.repository;

import com.code.acklet.tool.entity.ToolDocMedia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface ToolDocMediaRepository extends JpaRepository<ToolDocMedia, UUID> {
    long countByToolIdAndMediaType(UUID toolId, String mediaType);
    Optional<ToolDocMedia> findByFilename(String filename);
}
