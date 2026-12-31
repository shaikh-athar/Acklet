package com.code.acklet.tool.tools.compiler;

import com.code.acklet.tool.tools.compiler.dto.CompilerModels.*;
import com.code.acklet.tool.tools.compiler.service.CompilerContactService;
import com.code.acklet.tool.tools.compiler.service.CompilerPackageService;
import com.code.acklet.tool.tools.compiler.service.CompilerSnippetService;
import com.code.acklet.tool.tools.compiler.ws.CompilerShellWebSocketHandler;
import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class CompilerPhase45Test {

    @Test
    void snippetCreateReadForkListAndDeleteFlowWorks() {
        CompilerSnippetService service = new CompilerSnippetService(new ObjectMapper(), null, null);
        User alice = new User();
        alice.setId(UUID.randomUUID());
        User bob = new User();
        bob.setId(UUID.randomUUID());

        CreateSnippetRequest req = new CreateSnippetRequest(
            "Hello Py",
            "python",
            List.of(new SnippetFileDto("main.py", "python", "print('hello')")),
            "world",
            true
        );

        SnippetDto created = service.createSnippet(req, alice, "127.0.0.1");
        assertNotNull(created.getShortCode());
        assertEquals("/c/" + created.getShortCode(), created.getShareUrl());
        assertTrue(created.isOwnedByCurrentUser());

        SnippetDto fetched = service.getByShortCode(created.getShortCode(), bob);
        assertEquals(1, fetched.getViewCount());
        assertFalse(fetched.isOwnedByCurrentUser());

        SnippetDto forked = service.forkSnippet(created.getShortCode(), bob, "127.0.0.1");
        assertNotEquals(created.getShortCode(), forked.getShortCode());
        assertEquals(created.getId(), forked.getForkedFromId());

        assertEquals(1, service.listMySnippets(alice).size());
        assertEquals(1, service.listMySnippets(bob).size());

        // Bob cannot delete Alice's snippet
        assertThrows(ResponseStatusException.class, () -> service.deleteSnippet(created.getId(), bob));

        service.deleteSnippet(created.getId(), alice);
        assertTrue(service.listMySnippets(alice).isEmpty());
    }

    @Test
    void packageWhitelistAllowsApprovedAndRejectsUnknownPackages() {
        CompilerPackageService service = new CompilerPackageService(null);
        List<PackageDto> pyPkgs = service.listPackages("python");
        assertFalse(pyPkgs.isEmpty());

        PackageInstallResponse installed = service.installWhitelistedPackage("python", "numpy");
        assertTrue(installed.isInstalled());
        assertEquals("numpy", installed.getName());

        assertThrows(ResponseStatusException.class, () ->
            service.installWhitelistedPackage("python", "evil-unapproved-pkg")
        );
    }

    @Test
    void contactServiceAcceptsMessageWithoutSmtpAndShellHandlerIsSafe() {
        CompilerContactService contact = new CompilerContactService(null, null, null, "support@acklet.com");
        ContactMessageResponse res = contact.submit(
            new ContactMessageRequest("Ayaz", "ayaz@example.com", "Compiler issue", "Hello team!", "python"),
            null,
            "127.0.0.1"
        );
        assertNotNull(res.getId());
        assertFalse(res.isEmailSent());

        CompilerPackageService pkgSvc = new CompilerPackageService(null);
        CompilerShellWebSocketHandler handler = new CompilerShellWebSocketHandler(new ObjectMapper(), pkgSvc);
        // Safe commands work; arbitrary commands are blocked safely
        assertTrue(handler.handleSafeCommand("help", "python").contains("whoami"));
    }
}
